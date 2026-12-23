# TinyWars WebSocket 4 字节 `requestId` 帧头与前端 `Networks_Manager.request()` 全链路改造规格与里程碑蓝图

> **文档用途**：本文档为 TinyWars 跨三仓实施 **WebSocket 4 字节小端 `requestId` 传输帧头 + 后端全量显式 `ReplyTarget` 透传（含服务端 `ExpectedMsgFieldNumber` 守卫）+ 前端 `Networks_Manager.request()` / Push 双通道 + `ReadResource` 单一状态机（原生收编 `fetchData` 并在 M9 退役 `CachedDataAccessor`）+ `*Proxy.ts -> *Gateway.ts` 统一重命名**（选型：**方案 B**）的唯一权威技术规格与多里程碑执行蓝图。后续任意新会话只需结合根目录 `AGENTS.md` 及 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）阅读本文档，即可按里程碑 **M1–M9** 独立施工与验收，避免单次变更面积过大。
>
> **远期背景**：仓库计划接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览渲染。施工期间不并行开发其他功能、不中途上线，完工后前后端与协议统一上线，因此以架构纯净为最高准则，同时确保每个里程碑都可独立编译、测试与运行。
>
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：
> - `TinyWarsExternals`：Protobuf 协议源（`CommonProto.proto`）、错误码源与生成器
> - `TinyWarsGameServerCs`：.NET 10 + Microsoft Orleans 9.1.2 单进程 co-hosted Silo 服务端
> - `TinyWarsClientInVite`：Vite 8 + TypeScript 6 ESM 客户端

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

以下决策已全部拍板（含方案 B 架构增强），后续任意里程碑施工均必须严格遵守，不得私自折中或偏离：

1. **传输帧头与 Proto 契约（Transport Framing 与业务 Schema 解耦）**：
   - 所有 WebSocket 二进制帧统一采用固定 4 字节小端帧头：`[uint32 requestId (4B LE)][MessageContainer protobuf bytes]`。
   - `requestId == 0` 专留服务端主动推送（以及 M1–M8 过渡期前端旧 `Networks_Manager.send()`）；客户端 `request()` 上行从 `1` 开始自增，`uint32` 回绕 `0xFFFFFFFF -> 1`，严格跳过 `0`。
   - `NetMessage.MessageContainer` **不新增** `requestId` 字段，**不修改** `ProtoGenerator/index.ts`（`MessageCodes.ts`、`getMessageData()`、`ServerSchemaGenerator` 均零侵入）。
   - `CommonProto.proto` 仅修改一处业务特例，消除全仓唯一“ACK + 异步推 N 单包”的查询特例：`MsgUserGetPublicInfoArray.S` 新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`，直接随响应返回数组。
2. **后端全量显式透传（不使用隐式 `RequestContext`）**：
   - 定义 `[GenerateSerializer] readonly record struct ReplyTarget(string ConnectionId, uint RequestId)`（位于 `Twgs.Common/src/Net/ReplyTarget.cs`），显式替代全仓 **280** 个 `Nmh` handler、**226** 个带 `connectionId` 的 `IGrain*` 接口方法（含 `exe*` 及 **8** 个非 `exe` 命名的 Grain 方法：`sendAllEnabledBriefDataVersions`、`sendAllInfoVersions`、3 个 `createRoom`、3 个 `create*AndBroadcast`；`INetManager` 已注释不计，`IGrainUser.kickConnections` 保持 `ConnectionIdType?`）与 **822** 处发送调用中的 `connectionId` 参数。
   - 业务代码完全显式可追踪，编译器强制校验 `ConnectionId` 与 `RequestId` 成对传递；**显式传参无需任何 `RequestContext` 抑制（`Suppress`）规则**（例如 `checkAndHandleAutoActionRecursively()` 传 `replyTarget: null`、`_deleteRoom()` 不接收 `ReplyTarget` 参数，物理上天然只发 `requestId = 0` Push）。
3. **后端预编码缓存复用 + 服务端 `ExpectedMsgFieldNumber` 守卫 + 显式群发/广播重载**：
   - 保留 **13** 个 Grain 中全部 **20** 处预编码缓存 `NetPacket` 字段/字典（`_encodedMsg*`）。
   - `NetPacket` 构造时直接预留前 4 字节零值帧头 `[0, 0, 0, 0, ...protoBytes]`，并通过 $O(1)$ 读取 `protoBytes` 首段 varint `tag >> 3` 记录顶层 `msgFieldNumber`（无需反序列化、不改生成器）。
   - `NetPacket.withRequestId(uint requestId)`：`requestId == 0` 时零拷贝直接返回 `this`；`requestId > 0` 时分配新数组拷贝并写入前 4 字节小端 `requestId`（**严禁原地修改共享缓存 `bytes`**；彻底免除 Protobuf wire 追加与 varint 长度计算）。
   - `INetService` 提供显式带 `ReplyTarget?` 的发送/群发/广播重载：**仅命中 `replyTarget.ConnectionId` 的那一条连接附加 `requestId`**，其余玩家及同账号其他标签页均发 `requestId = 0` 的原始 `NetPacket`；**严禁跨 `userId` 补发**。
   - **服务端消息号一致性守卫（方案 B 核心增强）**：`_pendingReplies` 存储 `(ConnectionId, RequestId) -> ExpectedMsgFieldNumber`；`_sendToConnection` 打标前强制校验 `msg.msgFieldNumber == expectedFieldNumber || msg.msgFieldNumber == MsgCommonErrorFieldNumber (2)`。若不匹配（例如手滑把外层 `replyTarget` 错传给接收 `ReplyTarget?` 的附带推送方法，或回错消息类型如 `NmhAtSetBootTimer`），**拒绝打标、不销账 `_pendingReplies`、打 `Error` 日志并降级发 `requestId = 0` 原包**，将错包问题当场拦截在服务端。
4. **后端入口三道守卫**：
   - **帧长校验与限流 $O(1)$ 提取**：要求 `span.Length >= 4`，直接用 `BinaryPrimitives.ReadUInt32LittleEndian(span[..4])` 读取 `requestId`（无需任何 Protobuf wire 扫描器）；触发全局限流 `getLimiterForAll()` 时，直接回传带该 `requestId` 的 `MsgCommonError(Common_RequestTooFrequent_0001)`。
   - **前置强校验上行 `requestId > 0`**：在最终收口里程碑 **M9** 开启 `StrictRequireRequestId = true`，收到 `requestId == 0` 的客户端上行帧直接在 `MessageContainer.Parser.ParseFrom(span[4..])` **之前**回 `MsgCommonError(NetService_OnWebSocketReceived_0000)` 拒收，省去无效帧反序列化。
   - **异常与漏回包兜底**：解析 `span[4..]` 并提取首段 varint `expectedMsgFieldNumber`，登记 `_pendingReplies[(connectionId, requestId)] = expectedMsgFieldNumber`；`try/catch/finally` 包装 `await NmhPublics.handle(...)`，`catch` 与 `finally` 均须先确认连接仍存活（`getConnection(connectionId) is not null`），避免连接在请求处理中途断开时产生误报或竞态日志；未捕获异常回 `MsgCommonError(NetService_OnWebSocketReceived_0001, requestId)`，正常结束但未断线且未销账时打 `Error` 日志并兜底回 `MsgCommonError(NetService_OnWebSocketReceived_0002, requestId)`。
5. **前端 `Networks_Manager.request()` 强类型 Reject 契约与解码/日志优化**：
   - 提供强类型 `RequestMapping` / `ResponseMapping`，编译期禁止对 10 个无 `C` 的纯推送消息调用 `request()`。
   - 成功 `resolve(sData)`；所有失败（`"server_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`）统一 `reject(NetworkRequestError)`（附带 `kind`、`msgName`、`requestId`、`errorCode?`、`response?` 原始 `S`）。
   - 默认超时 `15_000 ms`（支持 `timeoutMs` 覆写，心跳用 `8_000 ms`，大包/存档可按需放宽到 `30_000–60_000 ms`），支持 `AbortSignal`，断线/销毁连接立即 fail-fast reject 全部在途请求。
   - **迟到包零解码丢弃**：`WebsocketConnection` 先读帧头前 4 字节小端 `requestId`，若 `requestId !== 0` 且在 `_pendingRequests` 中未命中（超时/取消/迟到），**直接丢弃该二进制帧，跳过 `MessageContainer.decode(rawBytes.subarray(4))`**。
   - **禁止用 `sData.toJson()` 读取 `errorCode`**：改用 $O(1)$ 生成 getter `getErrorCode()`，避免每次收包递归深拷贝整棵大地图/战局对象树；并在 `src/Logger.ts` 增加 `checkIsLogEnabled()`，在 `WebsocketConnection.ts` 日志参数求值 `msgData?.toJson()` 前加守卫，防止生产关闭日志后仍无谓执行全量 `toJson()`。
   - 最终收口（**M9**）彻底删除公开 `Networks_Manager.send()`。
6. **前端 Toast 策略**：
   - `server_error` 默认自动调用 `_feedbackHandler.onServerError(errorCode)`（沿用 `MsgMpwCommonHandleBoot` 与 `Common_RequestTooFrequent_0001` 豁免）。
   - `not_connected` 默认调用 `_feedbackHandler.onSendWhileDisconnected()`（A0014）。
   - `timeout` / `aborted` / `disconnected` 不弹 Toast。
   - 支持调用方传 `suppressErrorToast: true` 关闭；全部 **78** 处网络 `ReadResource` 的后台拉取默认传 `suppressErrorToast: true`（现有 86 处 `CachedDataAccessor` 中的其余 8 处为：1 处走 HTTP `fetchBinary` 的 `GameConfig`，以及 7 处因旧 fire-and-forget 批量请求遗留的空 Barrier，将在对应里程碑直接拆除）。
7. **前端 RPC / Push 正交双通道**：
   - 按 4 字节帧头分流：收到 `requestId !== 0` 时仅查找并结算 `_pendingRequests`（绝不重复转发 Push 监听器；超时/取消后的迟到包零解码直接丢弃）。
   - 收到 `requestId === 0` 时走 Push 通道（`addListeners`），且与 `request()` 复用同一纯状态更新函数 `applyMsgXxx(data)`，杜绝双倍应用与漏同步。
8. **前端读模型彻底升级（`ReadResource` 单一状态机收编 `fetchData` 并退役 `CachedDataAccessor`）**：
   - 现有 **86** 处 `CachedDataAccessor` 实为 **79 处 `ReadResource`（78 网络 + 1 HTTP `GameConfig`）+ 7 处空 `reqData` 的 Barrier 同步器**，没有任何独立于 `ReadResource` 的 `CachedDataAccessor`。
   - **79** 处 `ReadResource` 全部升级为 `createMemoryReadResource` / `createLayeredReadResource` 原生接收 `fetchData: (key: KeyType, signal: AbortSignal) => Promise<Undefinable<DataType>>`（将原两套嵌套状态机合二为一，不引入 `setCommitHooks` 倒挂回调）。
   - 单一状态机内置：唯一快照表、代际/ABA 防护（同时保护不接受 `AbortSignal` 的 HTTP 请求如 `GameConfigResource`）、每 key 唯一 `AbortController`、唯一 `normalizeData -> 快照写入 -> writeLocal -> onCommitted` 提交链、强类型 `KeyType` 直传（顺手消灭 `_parseCampaignMapKey` / `_parseLevelMapKey` 与 `_keyByCacheKey` 反查）。
   - **7** 处空 Barrier 在对应里程碑（M2/M6/M7/M8）直接拆除（改由父流程直接 `await` 批量 `Gateway` Promise）。
   - **M9** 同步拆除 `ReadResource` 的旧 `{ accessor }` 过渡分支、`ReadResourceController.updateOnRequestFailed`、`DomainReadModelRegistry.registerBarrierAccessor`，以及整个 **`src/auxiliaryTypes/CachedDataAccessor.ts`**（并移除 `src/internal.ts` L92 导出）。
   - **瞬态重试 + 指数退避 + Jitter**：仅对 `timeout` 与限流 `Common_RequestTooFrequent_0000` / `Common_RequestTooFrequent_0001` 重试，延迟按 `Math.min(8_000, retryDelayMs * (2 ** (attempt - 1))) * (0.75 + 0.5 * Math.random())` 计算（消除并发加载多 key 触发限流后的惊群效应）；确定性业务错误、`not_connected`、`disconnected`、`aborted` 立即失败不重试。
9. **Gateway 命名统一、查询通知时序修正与旧 Egret 面板最小过渡**：
   - 全仓 **17** 个 `*Proxy.ts` 同步重命名为 `*Gateway.ts`（完成后全仓共有 **28** 个 `*Gateway.ts`：**27** 个网络 Gateway + **1** 个本地单人 `src/singlePlayerWars/LocalGateway.ts`），保持 `src/internal.ts` 原导出行位置不变（依赖顺序敏感）并更新全仓引用。
   - 全部 **27** 个网络 Gateway 导出纯净新 `async` 方法（去掉历史 `req` 前缀，返回 rejecting Promise，供 Model、`AppCore` 与未来 React 调用）；旧 `reqXxx(...)` 保留为 2 行 `@deprecated` 薄包装（内部 `void xxx(...).catch(() => {})`）专供旧 Egret 面板过渡，杜绝误触发 `AppCore` 的 `window.unhandledrejection`。
   - **强制修正查询类通知时序**：`ReadResource` 查询型纯净 `Gateway` 方法仅调用 `Networks_Manager.request()` 返回数据，**严禁在返回前派发旧 `Msg*` 通知**（避免监听器在状态提交前读到旧快照或 `isFetching: true`）；若仍存在旧 Egret 面板监听对应查询通知，须挂在 `ReadResource` 的 `onCommitted` 钩子（或 `@deprecated reqXxx` 包装写入状态之后）派发；无监听方的查询通知直接清理。
   - 保留旧 Egret 面板真订阅的 `Msg*` 通知与 **5** 个旧面板仍在监听的 `Msg*Failed`（外加 1 个纯推送 `MsgRlwLevelClearValidatedFailed`），删除其余 **15** 个无人监听或被 `try/catch` 替代的死 `Msg*Failed`（同步清理 `src/notifications/Mapping.ts`）。
10. **每里程碑可编译、可测、可运行原则**：
    - M1 同步切换为 WebSocket 4 字节小端帧头（旧 `send()` 写入 `requestId = 0`，后端 `StrictRequireRequestId = false` 放行 `0`）；M1–M8 期间保留少量明确的过渡开关（`NmhPublics` 临时薄适配、`NetService.StrictRequireRequestId = false`、`Networks_Manager.send` `@deprecated`、`ReadResource` 旧 `{ accessor }` 分支与 `CachedDataAccessor.ts`），保证每个里程碑完工后全仓可编译、可测试、可运行；在 **M9** 一次性拆除全部过渡代码并退役 `CachedDataAccessor.ts`。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrModel["React / Model / AppCore\n(async/await + try/catch)"]
        LegacyPanel["Legacy Egret Panels\n(minimal transition)"]
        ReadRes["Unified ReadResource (79)\n(single state machine; fetchData\n+ Abort + exp backoff/jitter;\n7 barriers removed; CDA retired M9)"]
        GW["27 Network *Gateway.ts\n(async xxx + @deprecated reqXxx;\nquery methods emit no pre-commit notify)"]
        NM["Networks_Manager & WebsocketConnection\n(4B LE header: 0=Push, >0=RPC;\nzero-decode drop late RPC;\ngetErrorCode() O(1))"]
        ReactOrModel --> GW
        ReadRes --> GW
        LegacyPanel -->|"reqXxx() thin wrapper"| GW
        GW -->|"request(msgName, c, opts)"| NM
        NM -->|"onPush (header == 0)"| GW
        GW -->|"shared applyMsgXxx()"| ReadRes
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9)"]
        direction TB
        WS["NetService.OnWebSocketReceived\n(1. 4B header O(1) extract + limiter\n2. reqId==0 reject before ParseFrom (M9)\n3. _pendingReplies[ExpectedMsgFieldNumber])"]
        NMH["NmhPublics & 280 Nmh*.cs\n(explicit ReplyTarget)"]
        Grains["37 Active Grain Interfaces &\n34 War Executors\n(explicit ReplyTarget / ?;\nno Suppress() needed)"]
        Send["INetService.send / broadcast\n(verify msgFieldNumber;\nNetPacket.withRequestId copy 4B head)"]
        Cache[("13 Grains / 20 Cached\nNetPacket ([0,0,0,0]+proto,\nmsgFieldNumber)")]
        WS --> NMH --> Grains --> Send
        Cache --> Send
    end

    NM <-->|"WebSocket binary frame\n[4B LE uint32 requestId][MessageContainer]"| WS
    Send -->|"ReplyTarget conn: 4B head=requestId\nOther conns / broadcast: raw packet (0)"| NM
```

---

## 3. 传输帧头、Proto 与错误码详细规范

### 3.1 WebSocket 4 字节二进制帧协议规范
所有 WebSocket 二进制消息（上行与下行）统一采用如下固定帧格式：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` Little-Endian | `requestId`：`0` = 服务端主动 Push（及 M1–M8 过渡期前端 `send()`）；`1..0xFFFFFFFF` = 客户端 RPC 请求及对应响应 |
| `4..N-1` | `N - 4` 字节 | Protobuf 二进制 | 原始 `CommonProto.NetMessage.MessageContainer` 编码字节 |

- **帧长守卫**：服务端或客户端收到长度 `< 4` 字节的二进制帧直接丢弃（可记 Debug/Warn 日志，不抛异常）。
- **与 Proto 完全解耦**：`MessageContainer` 不含 `requestId` 字段；`ProtoGenerator/index.ts`、`MessageCodes.ts`、`MessageContainer.getMessageData()`、`ServerSchemaGenerator` 全部零修改。
- **抓包调试提示**：用 `protoc --decode` 解码原始 WebSocket 二进制帧时，先跳过前 4 字节即可还原标准 `MessageContainer` protobuf。
- **过渡期兼容**：M1 一次性切换前后端帧头格式；旧 `Networks_Manager.send()` 写 4 字节 `0` 头，服务端 `StrictRequireRequestId = false`（M1–M8）放行 `requestId == 0` 上行帧，M9 改为 `true` 并在 `ParseFrom` 之前拒收。

### 3.2 `CommonProto.proto` 改动（仅业务特例，不改生成器）
文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁止整文件读取**，仅编辑目标行段；若涉及 `reserved`，仅允许数字声明）。

1. **`NetMessage.MessageContainer`（约 L4009）**：**不作任何修改**（不新增 `requestId` 字段）。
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
3. **发布与核对**：
   - **无需修改也无需重新编译 `ProtoGenerator/index.ts`**；
   - 直接在 `../TinyWarsExternals/utils/ProtoGenerator/` 执行 `& $env:ComSpec /c publish.bat`；
   - `publish.bat` 中间步骤失败仍可能退出码 `0`，必须人工核对完整日志与生成文件 diff（确认 `MsgUserGetPublicInfoArray/S` 新增字段 `3` 且 `MessageCodes.ts`、`MessageContainer.ts`、`MessageContainerAccessor.cs` 无任何 `requestId` 字段）。另注：被 `.gitignore` 忽略的 `protoDist/CommonProto.json` 可能残留历史实验输出，跑 `publish.bat` 时会被覆盖，施工前核对时勿被误导。

### 3.3 `ErrorCodeGenerator` 新增错误码
文件：`../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts`（**追加到文件末尾**，避免既有枚举整数漂移），然后运行 `../TinyWarsExternals/utils/ErrorCodeGenerator/` 下的 `& $env:ComSpec /c publish.bat`：
```ts
    NetService_OnWebSocketReceived_0000, // 客户端上行 requestId 为 0 / 缺失
    NetService_OnWebSocketReceived_0001, // handler 执行期发生未捕获异常兜底
    NetService_OnWebSocketReceived_0002, // handler 正常结束但未发送带对应 requestId 的回包兜底
```

---

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`）

### 4.1 `ReplyTarget` 结构体
新增 `Twgs.Common/src/Net/ReplyTarget.cs`：
```csharp
namespace Twgs.Common.Net;

[GenerateSerializer]
public readonly record struct ReplyTarget(
    [property: Id(0)] string ConnectionId,
    [property: Id(1)] uint RequestId
);
```
- 全量替代 `Nmh*.handle(...)` 与 `IGrain*.exe*(...)` 中的 `connectionId` 参数。
- 纯内部推送/双用途的 18 个 Grain 方法使用 `ReplyTarget? replyTarget = null`（当由登录附带推送等触发且目标为特定连接但不关联上行请求时，传 `new ReplyTarget(connectionId, 0)`；当目标是 `userId` 时传 `null`）。
- 显式透传模式下，任何不接收 `ReplyTarget`（或传入 `null`）的方法（如 `GrainMpwWar.checkAndHandleAutoActionRecursively`、`Grain*Room._deleteRoom`）天然只会发 `requestId = 0` Push，无需任何 `Suppress()` 作用域。

### 4.2 `NetPacket` 4 字节预留头与顶层字段号读取
修改 `Twgs.Common/src/Net/NetPacket.cs`（使用 `System.Buffers.Binary.BinaryPrimitives`）：
```csharp
public readonly struct NetPacket {
    public const int HeaderSize = 4;
    public const int MsgCommonErrorFieldNumber = 2;

    public readonly byte[] bytes;          // 布局：[0..3] 小端 uint32 requestId（构造时为 0）+ [4..] MessageContainer bytes
    public readonly int    msgFieldNumber; // 顶层 MessageContainer 首个 field number（0 表示空包/未知）

    public NetPacket(MessageContainer msg) {
        var size = msg.CalculateSize();
        var buf  = new byte[HeaderSize + size];
        if (size > 0) {
            using var cos = new Google.Protobuf.CodedOutputStream(buf, HeaderSize, size);
            msg.WriteTo(cos);
        }
        this.bytes = buf;
        this.msgFieldNumber = TryReadFirstFieldNumber(buf.AsSpan(HeaderSize), out var fieldNumber)
            ? fieldNumber
            : 0;
    }

    public NetPacket(byte[] framedBytes) {
        this.bytes = framedBytes;
        this.msgFieldNumber = framedBytes.Length > HeaderSize
            && TryReadFirstFieldNumber(framedBytes.AsSpan(HeaderSize), out var fieldNumber)
                ? fieldNumber
                : 0;
    }

    public NetPacket withRequestId(uint requestId) {
        if (requestId == 0) {
            return this;
        }
        var copy = new byte[this.bytes.Length];
        Buffer.BlockCopy(this.bytes, 0, copy, 0, this.bytes.Length);
        BinaryPrimitives.WriteUInt32LittleEndian(copy.AsSpan(0, HeaderSize), requestId);
        return new NetPacket(copy, this.msgFieldNumber);
    }

    private NetPacket(byte[] framedBytes, int msgFieldNumber) {
        this.bytes          = framedBytes;
        this.msgFieldNumber = msgFieldNumber;
    }

    public static bool TryReadFirstFieldNumber(ReadOnlySpan<byte> protoBytes, out int fieldNumber) {
        uint tag = 0;
        var shift = 0;
        for (var i = 0; i < protoBytes.Length && shift < 35; ++i) {
            var b = protoBytes[i];
            tag |= (uint)(b & 0x7F) << shift;
            if ((b & 0x80) == 0) {
                fieldNumber = (int)(tag >> 3);
                return fieldNumber > 0;
            }
            shift += 7;
        }
        fieldNumber = 0;
        return false;
    }
}
```
- **核心约束**：
  - `withRequestId(0)` 零拷贝直返 `this`；`withRequestId(> 0)` **必须拷贝新数组**再写前 4 字节，**严禁原地修改 `this.bytes`**（否则会污染 13 个 Grain 的共享预编码缓存包，且并发发送存在数据竞态）。
  - 现有 `NetPacket.bytes` 全仓仅在 `NetClientConnection.send(NetPacket)` 一处直接读取，构造预留 4 字节头后无需修改其他业务代码。
  - 若需直接从原始 `byte[]`（无 4B 头）构造，注意统一改经 `MessageContainer` 或提供明确命名的静态工厂方法 `FromProtoBytes(ReadOnlySpan<byte>)`，避免误把裸 protobuf 当作已带 4B 头的 `framedBytes`。

### 4.3 `INetService` 显式重载、精确打标与 `ExpectedMsgFieldNumber` 守卫
修改 `Twgs.Common/src/Net/INetService.cs` 与 `Twgs.MainServer/src/Net/NetService.cs`：
- 新增/调整接口方法：
  ```csharp
  // 单连接回复（requestId > 0 时校验 msgFieldNumber 并销账 _pendingReplies；requestId == 0 时发原包）
  public void send(in ReplyTarget replyTarget, NetPacket msg);

  // 18 个兼顾 RPC 回复与内部推送的 Grain 方法专用
  public void send(ReplyTarget? replyTarget, int fallbackUserId, NetPacket msg);

  // 单用户多标签页同步：仅 replyTarget.ConnectionId 打标并销账，其余连接发 requestId=0 原包
  public void send(int userId, NetPacket msg, ReplyTarget? replyTarget = null);

  // 多人群发：仅命中的 replyTarget.ConnectionId 打标并销账，其余玩家/标签页发 requestId=0 原包
  public void send(in IEnumerable<int> userIdArray, NetPacket msg, ReplyTarget? replyTarget = null);

  // 广播：仅命中的 replyTarget.ConnectionId 打标并销账，其余连接发 requestId=0 原包
  public void broadcast(NetPacket msg, bool usersOnly, ReplyTarget? replyTarget = null);
  ```
- 保留 `send(in ConnectionIdType connectionId, NetPacket msg)` 与 `send(in IEnumerable<ConnectionIdType> connectionIdArray, NetPacket msg)` **仅用于纯服务端推送**（`requestId = 0`，前者用于单连接推送，后者被 `GrainUser._sendKickOffMessage`（`GrainUser.cs:194`）用于顶号踢出多条旧连接）。
- **边界处理（严禁跨 `userId` 补发）**：
  - 在 `send(int userId, msg, replyTarget)` 中，**绝对禁止**在 `replyTarget.ConnectionId` 不属于该 `userId` 时跨用户补发到 `replyTarget.ConnectionId`！原因：仓库多处 `foreach (userId)` 循环会为不同玩家构造**不同内容的私有/视角包**后调用 `send(userId, perUserPacket, ...)`——例如 `Common.postProcessMpwWarOperation`（迷雾战局按队伍视角生成 `MsgMpwExecuteWarOperation`）、`GrainMrrRoom` / `GrainMmrRoom` / `GrainAtrRoom`（仅对 `userId == requesterUserId` 填入秘密 `BannedCoIdArray` / `CoId`，对对手隐藏）、`GrainChatPrivate`。若在 `userId != requesterUserId` 时补发给 `replyTarget.ConnectionId`，会把对手的迷雾视角包或隐藏信息包带上发起者的 `requestId` 泄露给发起者！
  - 安全不变量：`send(int userId, msg, replyTarget)` **永远不会**向不属于该 `userId` 的连接发送数据；仅当 `connId == replyTarget.ConnectionId` 确实属于该 `userId` 时才尝试附加 `replyTarget.RequestId` 并销账 `_pendingReplies`（循环调用方也建议显式传 `userId == requesterUserId ? replyTarget : null`）。`send(userIds, msg, replyTarget)` 与 `broadcast(msg, usersOnly, replyTarget)` 同理仅对命中的 `replyTarget.ConnectionId` 尝试打标，同时防止同一次 `send` 里同一 `connectionId` 重复被发两次时重复打标。
  - 若因真实逻辑缺陷或竞态导致发起者连接未收到带 `requestId` 的包，由 `_pendingReplies` 守卫（且确认连接仍存活）负责暴露并兜底回 `0002`。
- **过渡期重载二义性提示（M1–M8）**：当 `send(ConnectionIdType?, int, NetPacket)` 与 `send(ReplyTarget?, int, NetPacket)` 共存期间，严禁在调用处传无类型字面量 `null`（会触发 C# `CS0121` 重载二义性），应显式强转（如 `(ReplyTarget?)null`）或直接迁移对应调用点。
- **单次打标、`ExpectedMsgFieldNumber` 校验与销账**：
  在 `NetService` 内部维护 `private readonly ConcurrentDictionary<(ConnectionIdType ConnectionId, uint RequestId), int> _pendingReplies = new();` 并实现统一底层辅助方法 `_sendToConnection(ConnectionIdType connectionId, NetPacket msg, uint requestId)`：
  1. 若 `requestId == 0`：直接 `this.getConnection(connectionId)?.send(msg); return;`。
  2. 若 `requestId > 0`：查 `this._pendingReplies.TryGetValue((connectionId, requestId), out var expectedFieldNumber)`：
     - 未命中（如连接已断开、已销账或重复发送）：打 `Warning` 日志，降级以 `msg`（`requestId = 0`）发送，绝不重复消费或制造脏回包。
     - 命中但 `(msg.msgFieldNumber != expectedFieldNumber) && (msg.msgFieldNumber != NetPacket.MsgCommonErrorFieldNumber)`：**打 `Error` 日志（含 `connectionId`、`requestId`、`expectedFieldNumber`、`actualFieldNumber`），拒绝打标且不移除 `_pendingReplies`，降级发 `msg`（`requestId = 0`）原包**。
     - 校验通过且 `this._pendingReplies.TryRemove((connectionId, requestId), out _)` 成功：调用 `this.getConnection(connectionId)?.send(msg.withRequestId(requestId))`。
  - 说明：`_sendErrorToConnection(connectionId, requestId, errorCode)`（限流、`0000`、`0001`、`0002`）直接构造 `MsgCommonError`（field number `2`）并调用 `msg.withRequestId(requestId)` 发送。
  - 若 `userId` 在执行完登出或刚被顶号时已不在线，`send` 对已关闭连接不会发包；`OnWebSocketClosed` 负责清理该 `connectionId` 在 `_pendingReplies` 中残留的所有 key。

### 4.4 `NetService.OnWebSocketReceived` 入口守卫流程
> **插件 DI 结构注意**：在 `Twgs.MainServer/src/Net/NetService.cs` 中，`OnWebSocketReceived` 与 `OnWebSocketClosed` 位于私有嵌套类 `WebSocketReceivedPlugin` / `WebSocketClosedPlugin` 内，目前 TouchSocket 容器仅注册了 `INetService`。施工时需在 `setupWebSocketService()` 中同时注册 `NetService` 单例（或在 `NetService` 上暴露内部辅助方法供插件调用），以在接收插件、`NetService.send(...)` 与断线插件之间安全共享 `_pendingReplies`。

1. 仅处理 `WSDataType.Binary` 且 `e.DataFrame.FIN` 的帧，更新 `connection.setLastActivityTimestamp(...)`。
2. **帧长校验与 $O(1)$ 读取 `requestId`**：
   - `var span = e.DataFrame.PayloadData.Span;`
   - 若 `span.Length < NetPacket.HeaderSize`，直接 `return`（不抛异常）。
   - `var requestId = BinaryPrimitives.ReadUInt32LittleEndian(span[..NetPacket.HeaderSize]);`
   - `var protoSpan = span[NetPacket.HeaderSize..];`
3. **全局限流**：若 `!connection.checkAndUpdateLimiter(NetRequestLimiter.getLimiterForAll())`：
   - 构造 `MsgCommonError(Common_RequestTooFrequent_0001)`，若 `requestId > 0` 用 `withRequestId(requestId)` 发送，否则发原包；直接 `return`。
4. **前置上行 `requestId > 0` 校验（位于 `ParseFrom` 之前）**：
   - 若 `StrictRequireRequestId && requestId == 0`：发送 `MsgCommonError(NetService_OnWebSocketReceived_0000)` 并直接 `return`（**M1–M8 期间 `StrictRequireRequestId = false`，M9 切换为 `true`**）。
5. **反序列化与提取 `expectedMsgFieldNumber`**：
   - `MessageContainer.Parser.ParseFrom(protoSpan)` 解码失败直接 `return`。
   - `NetPacket.TryReadFirstFieldNumber(protoSpan, out var expectedFieldNumber);`
6. **登记在途并异步托管执行**：
   - 构造 `var replyTarget = new ReplyTarget(connectionId, requestId);`。
   - 若 `requestId > 0`，登记 `_pendingReplies.TryAdd((connectionId, requestId), expectedFieldNumber);`（若同一连接重复并发同 `requestId`，记录 Warning）。
   - 调用独立私有方法 `this._netService.handleWithGuardAsync(connectionId, requestId, expectedFieldNumber, container)`（不阻塞接收循环）：
     ```csharp
     try {
         await NmhPublics.handle(this._netService, this._netService.getOrleansClusterClient(), replyTarget, container);
     } catch (Exception ex) {
         if ((requestId > 0) && this._pendingReplies.TryRemove((connectionId, requestId), out _)) {
             if (this._netService.getConnection(connectionId) is not null) {
                 this._netService.getLogger().LogError(ex, "Unhandled exception while handling request {RequestId} (field {ExpectedField}) on {ConnectionId}", requestId, expectedFieldNumber, connectionId);
                 this._sendErrorToConnection(connectionId, requestId, ServerErrorCode.NetService_OnWebSocketReceived_0001);
             }
         } else {
             this._netService.getLogger().LogError(ex, "Unhandled exception while handling request {RequestId} (field {ExpectedField}) on {ConnectionId}", requestId, expectedFieldNumber, connectionId);
         }
     } finally {
         if ((requestId > 0) && this._pendingReplies.TryRemove((connectionId, requestId), out _)
             && (this._netService.getConnection(connectionId) is not null)
         ) {
             this._netService.getLogger().LogError("Missing reply for request {RequestId} (field {ExpectedField}) on {ConnectionId}", requestId, expectedFieldNumber, connectionId);
             this._sendErrorToConnection(connectionId, requestId, ServerErrorCode.NetService_OnWebSocketReceived_0002);
         }
     }
     ```
   - 说明：`finally` 中必须校验 `getConnection(connectionId) is not null`，以防 `GrainUser.exeUserLogin` / `exeUserSilentLogin` 等在连接中途关闭时提前 `return` 与 `OnWebSocketClosed` 竞态产生误报。
   - `OnWebSocketClosed` 时清理 `_pendingReplies` 中所有 `key.ConnectionId == connectionId` 的记录，防止断线泄漏内存。

### 4.5 后端特殊清单（全量实测盘点）

1. **9 个当前缺少 `connectionId` 的 `IGrain*.exe*` 方法（必须补加 `ReplyTarget`）**：
   - `IGrainChatMapReview.exeChatAddMessage`
   - `IGrainChatPrivate.exeChatAddMessage`
   - `IGrainChatPublicChannel.exeChatAddMessage`
   - `IGrainMmrManager`：`exeMmrSetMaxConcurrentCount`、`exeMmrSetBannedNormalMapIdArray`、`exeMmrSetBootTimerDaysRange`
   - `IGrainMrrManager`：`exeMrrSetMaxConcurrentCount`、`exeMrrSetBannedNormalMapIdArray`、`exeMrrSetBootTimerDaysRange`
   > 说明：`IGrainMpwWar.exeMpwCommonMarkGrid` 实际**已有多行声明的 `string connectionId`**（`IGrainMpwWar.cs:29-35`），M6 直接升级为 `ReplyTarget` 即可；`IGrainReplayManager.exeGmUpdateReplayInfo(int replayId)` 返回 `Task<bool>` 且不发包，无需 `ReplyTarget`。
   >
   > **8 个当前带 `connectionId` 的非 `exe` 命名 Grain 接口方法（同样必须升级为 `ReplyTarget`）**：
   > - `IGrainNormalMapManager.sendAllEnabledBriefDataVersions`（M2）
   > - `IGrainReplayManager.sendAllInfoVersions`（M6）
   > - `IGrainCcrManager.createRoom`、`IGrainMcrManager.createRoom`、`IGrainMfrManager.createRoom`（M4）
   > - `IGrainMpwManager.createMcwAndBroadcast`、`createCcwAndBroadcast`、`createMfwAndBroadcast`（M4 提前升级）
   > - （`IGrainUser.kickConnections(ConnectionIdType? excludeConnectionId, int reason)` 仅用于剔除判断，保持 `ConnectionIdType?` 不变；`INetManager.cs` 全文已注释不计。）
2. **18 个当前使用 `string? connectionId = null` 的双用途 `IGrain*.exe*` 方法（升级为 `ReplyTarget? replyTarget = null`）**：
   - `IGrainAutoTourney` (5)：`exeAtGetRegistrationInfo`、`exeAtGetTourneyInfo`、`exeAtGetFullBracketInfo`、`exeAtGetFullMapInfo`、`exeAtGetUserArray`
   - `IGrainAutoTourneyManager` (2)：`exeAtGetGlobalSettings`、`exeAtGetPhaseInfo`
   - `IGrainBroadcastManager` (1)：`exeGetAllMessageIdArray`
   - `IGrainMailManager` (1)：`exeMailGetAllMailArray`
   - `IGrainNormalMapManager` (1)：`exeMmGetReviewingMaps`
   - `IGrainMmrManager` (3)：`exeMmrGetMaxConcurrentCount`、`exeMmrGetBannedNormalMapIdArray`、`exeMmrGetBootTimerDaysRange`
   - `IGrainMrrManager` (3)：`exeMrrGetMaxConcurrentCount`、`exeMrrGetBannedNormalMapIdArray`、`exeMrrGetBootTimerDaysRange`
   - `IGrainUser` (2)：`exeUserGetPublicInfo`、`exeUserGetBriefInfo`
   > 说明：`GrainUser.cs` 登录成功后 fire-and-forget 触发的那 9 个附带推送调用（L695–704 / L769–778），最终必须全部显式传 `new ReplyTarget(replyTarget.ConnectionId, 0)`（**绝不能透传登录请求的 `requestId`**），保证全部作为 `requestId = 0` Push 下发。**分里程碑适配**：M2 中仅 `IGrainNormalMapManager.exeMmGetReviewingMaps` 升级了 `ReplyTarget?`，因此 M2 仅将 `exeMmGetReviewingMaps` 改为 `new ReplyTarget(replyTarget.ConnectionId, 0)`、其余 8 处暂传 `replyTarget.ConnectionId`；M3 升级 2 处（`exeMailGetAllMailArray`、`exeGetAllMessageIdArray`）；M5 升级其余 6 处（`IGrainMrrManager` × 3、`IGrainMmrManager` × 3）。
   >
   > 另有 **4 个私有双用途辅助方法**也使用了 3 参数 `send(connectionId, userId, ...)`，须在对应里程碑同步升级为 `ReplyTarget?`：`GrainCampaignManager._exeCmGetDesigningCampaignIdArray`（L85，M7；L38 传 `null`，过渡期须强转 `(ReplyTarget?)null` 防 `CS0121`）、`GrainRlwCampaignManager._exeRmGetDesigningCampaignIdArray`（L90，M8；L41 传 `null`，过渡期须强转 `(ReplyTarget?)null` 防 `CS0121`）、`GrainMpwWar.sendWatchOutgoingInfo`（L1616，M6）与 `GrainMpwWar.sendWatchIncomingInfo`（L1642，M6）。
3. **13 个 Grain / 20 处缓存 `NetPacket` 字段/字典（全部原样保留，经 `withRequestId` 复用）**：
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
4. **多人战局操作执行链（`Twgs.Common`）**：
   - 实际代码现状：`Common.postProcessMpwWarOperation`（`Twgs.Common/src/warOperations/executors/utils/Common.cs:49-58`）及全部 **34 个操作执行器**（`Twgs.Common/src/warOperations/executors/utils/{Player,System,Unit}*.cs`：`Player*` 8 + `System*` 7 + `Unit*` 19）的 `executeAndRespond` 方法目前均**没有** `connectionId` 参数（仅 `Executor.executeAndRespond` 的错误分支使用 `connectionId`）。
   - M6 改动：`Executor.executeAndRespond` 将 `string? connectionId` 升级为 `ReplyTarget? replyTarget`（真人操作 `exeMpwExecuteWarOperation` 传入 `replyTarget`；`checkAndHandleAutoActionRecursively` 触发的 AI/系统自动操作传 `null`，物理隔离不沾染 `requestId`），并将 `int? requesterUserId` 与 `ReplyTarget? replyTarget` 一并通过全部 34 个操作执行器返回的委托签名（`Func<ChangedThingsForWarOperation, int, int?, ReplyTarget?, Dictionary<int, WoContainer>?>`）透传进 `Common.postProcessMpwWarOperation`（同步为 `postProcessMpwWarOperation` 增加 `int? requesterUserId` 与 `ReplyTarget? replyTarget` 参数），在 **L78（复用缓存包）与 L100（新生成包）两处**均传给 `netService.send(userId, encodedMessage, userId == requesterUserId ? replyTarget : null)`。
   - **顺手修复既有双发错包 Bug**：`GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）在 `Executor.executeAndRespond` 已回错返回 `null` 后，又发了第二次 `MsgMpwExecuteWarOperation` 错误包，M6 一并移除重复发送，同时在 `Executor.sendResponseForError` 中补充设置 `responseData.WarId`（取 `war.getWarId()`）以保持错误包字段一致。
5. **`NmhUserGetPublicInfoArray` 直返数组改造**：
   - 移除原有“先回空 ACK 再 fire-and-forget 推 N 个 `MsgUserGetPublicInfo.S`”模式。
   - 在 `IGrainUser` 提供只读方法 `Task<byte[]?> getEncodedUserPublicInfo()`。**注意**：`GrainUser._encodedMsgUserGetPublicInfo`（L1614–1637）缓存的是带 4B 帧头 + 外层 `MessageContainer`（包裹 `MsgUserGetPublicInfo.S`）的 `NetPacket`，不是裸 `UserPublicInfo` 字节，因此**不能**直接返回 `_encodedMsgUserGetPublicInfo.bytes`；应抽取共用 `_generateUserPublicInfo()` 辅助方法，或单独维护 `byte[]? _encodedUserPublicInfo` 并在现有全部 14 处 `_encodedMsgUserGetPublicInfo = null` 同步置空。在 `NmhUserGetPublicInfoArray` 中并发查出存在的用户 `UserPublicInfo` 后解析/填入 `responseData.UserPublicInfoArray`，一次性通过 `netService.send(replyTarget, response.createNetPacket())` 返回。
6. **后端延迟发包、0~N 回包与必须用 `requestId = 0` 的内部附带推送清单（全量实测核查）**：
   - **`GrainChatMapReview.exeChatAddMessage`（L64–L79，M3 必改）**：地图委员会成员（`requesterUserId != toTarget`）发言时，目前对发起者的发包在未 await 的 `_ = Task.WhenAll(taskList)` 异步任务中，必触发 `Missing reply (0002)`。必须将对发起者的 `send(requesterUserId, encodedResponse, replyTarget)` 提到同步路径，并在异步委员广播循环中排除 `requesterUserId`。
   - **`NmhGmUpdateReplayInfo`（L53–L64，M3 必改）**：目前在 `for` 循环中每命中一条发一次 `MsgGmUpdateReplayInfo.S`（0 条命中触发 `0002`，多条命中后续包被客户端丢弃且易超 15s）。改为校验通过并置 `isGenerating = true` 后**立即回单次 ACK（带 `replyTarget`）**，再在后台任务中执行循环并用 `try/finally` 重置 `isGenerating = false`（或改为单次汇总回包）。
   - **`NmhMeSubmitNormalMap`（L157，M3 过渡适配 + M7 随 `NmhMeSubmitNormalMap` 升级）**：内部 fire-and-forget 调用 `actionForAddChatMessage.handle(...)` 在 **M3**（`NmhChatAddMessage.handle` 改接收 `ReplyTarget` 时）即须改为传 `new ReplyTarget(connectionId, 0)` 以保持编译通过；M7 升级 `NmhMeSubmitNormalMap` 自身时再改为 `new ReplyTarget(replyTarget.ConnectionId, 0)`，严禁透传 `MsgMeSubmitNormalMap` 的 `RequestId`。
   - **全部其余附带推送调用（均必须显式传 `new ReplyTarget(replyTarget.ConnectionId, 0)` 或纯 `connectionId` 推送，严禁透传外层 `RequestId`；即使误传也会被服务端 `ExpectedMsgFieldNumber` 守卫拦截）**：
     - `GrainUser` 登录/静默登录触发的 9 个附带推送（L695–704 / L769–778；按 M2 / M3 / M5 分阶段切为 `new ReplyTarget(replyTarget.ConnectionId, 0)`）；
     - 全部 **8** 处 `exeChatAddMessage*` 之后的 `MsgChatUpdateReadProgress`（3 个 Chat Grain + 3 个 Room Grain + `GrainMpwWar` 2 个方法）；
     - `GrainAutoTourney` **7** 处（L494 / L536 / L718 / L736 / L737 / L745 / L751）与 `GrainAutoTourneyManager` **5** 处（L173 / L174 / L204 / L205 / L246，其中 L173 与 L204 为 `exeAtCreateTourney` / `exeAtDeleteLastTourney` 内调用的 `this._exeAtGetPhaseInfo`；仅 L250 `exeAtGetPhaseInfo` 自身入口透传 `replyTarget`）内部附带调用 `exeAtGet*`；
     - `GrainCampaign.exeCmCreateCampaignMap`（L216）附带调 `exeCampaignGetMapTimestamp`，`GrainRlwCampaign.exeRmCreateLevel`（L272）附带调 `exeRlwGetMapTimestamp`；
     - `NmhGmSetUserPrivilege`（L126；L124 为 `netService.send(targetUserId, encodedResponse)`）附带调 `targetUser.exeUserGetPublicInfo`；
     - `Grain{Mcr,Mfr,Ccr}Room` 各错误分支调用的 `sendRoomPlayerInfo(connectionId)` 以及 `exeDeletePlayer` 推给被踢玩家的 `Msg*ExitRoom`；
     - `Grain{Mrr,Mmr,Atr}Room.exe*SetBannedCoIdArray` 附带推 `Msg*GetRoomPublicInfo`；
     - `GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 附带推 `MsgMpwCommonBroadcastGameStart`。
   - **顺手修复 `NmhAtSetBootTimer.cs:64` 拼写 Bug（M5）**：错误回包目前误构造成 `response.MsgAtSetName`，应改为 `response.MsgAtSetBootTimer`。

---

## 5. 前端网络、读模型与 Gateway 架构规范（`TinyWarsClientInVite`）

### 5.1 `WebsocketConnection` 4 字节帧头与 `Networks_Manager.request()` 双通道

#### A. `src/Logger.ts` 与 `src/networks/WebsocketConnection.ts` 改动
1. **`src/Logger.ts`**：新增导出 `export function checkIsLogEnabled(): boolean { return LOG_LEVEL <= LogLevel.Log; }`，避免关闭日志时调用方在参数求值阶段仍执行昂贵的 `toJson()`。
2. **`src/networks/WebsocketConnection.ts`**：
   - 新增 `sendFrame(requestId: number, payload: Uint8Array): void`：分配 `new Uint8Array(4 + payload.byteLength)`，用 `DataView` 写入小端 `uint32` `requestId`（offset `0`），拷贝 `payload` 到 offset `4` 并发送。
   - 构造参数增加可选钩子 `shouldDecodeRequestId?: (requestId: number) => boolean`，回调签名升级为 `callbackOnConnectionData: (connection, container, requestId: number) => void`。
   - `_onWebSocketConnectionData` 收到二进制帧后：
     - 校验 `rawBytes.byteLength >= 4`，否则 `Logger.warn(...)` 并直接 `return`；
     - `const requestId = new DataView(rawBytes.buffer, rawBytes.byteOffset, 4).getUint32(0, true);`
     - **迟到包零解码丢弃**：若 `requestId !== 0 && shouldDecodeRequestId && !shouldDecodeRequestId(requestId)`，直接 `return`（跳过 `MessageContainer.decode(rawBytes.subarray(4))`）；
     - 否则 `const msgContainer = MessageContainer.decode(rawBytes.subarray(4));`；
     - **日志求值守卫**：仅在 `Logger.checkIsLogEnabled()` 为 `true` 时才调用 `msgData?.toJson()` 并打印日志。

#### B. `src/networks/Manager.ts` 改动
```ts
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

// 从 MessageContainer 仅筛选包含 c 字段的请求消息（编译期排除 10 个纯推送消息）
export type RequestMapping = {
    [M in NonNullable<ReturnType<MessageContainer["getMessageData"]>> as
        M extends { getC(): infer C }
            ? (NonNullable<C> extends object ? ReturnType<M["getSchemaName"]> : never)
            : never
    ]: M extends { getC(): infer C }
        ? Parameters<NonNullable<C>["loadJson"]>[0]
        : never;
};

export function request<K extends keyof RequestMapping>(
    msgName : K,
    payload : RequestMapping[K],
    options?: RequestOptions,
): Promise<ResponseMapping[K]>;
```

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
3. 分配 `requestId`：`uint32` 自增，回绕 `0xFFFFFFFF -> 1`（绝不为 `0`）。
4. 显式编码业务体 `const encodedPayload = MessageContainer.fromJson({ [msgName]: { c: payload } } as MessageContainerJson).encode();` 后调用 `connection.sendFrame(requestId, encodedPayload)`（日志打印直接用入参 `msgName`，彻底消灭靠 `for..in` 猜第一个 key 的脆弱 `getMessageName`）。
5. 登记 `_pendingRequests.set(requestId, entry)` 并挂载超时定时器（默认 `15_000 ms`）与 `signal.addEventListener("abort", ..., { once: true })`（触发时清理并 `reject("aborted")`）。
6. `initConnection()` 向 `WebsocketConnection` 传入 `shouldDecodeRequestId: (reqId) => _pendingRequests.has(reqId)`，让超时/取消后的迟到包在解码前即被丢弃。
7. `_onConnectionClosed` / `_onConnectionErrored` / `destroyConnection` → 清空 `_pendingRequests` 并全部 fail-fast `reject("disconnected")`（不重复弹 Toast，重连状态与提示仍走既有路径）。
8. **收包路由 `dispatchWithContainer(container, requestId = 0)`**（保留 `requestId` 默认 `0` 以兼容存量 Push 单测）：
   - **当 `requestId !== 0`（RPC 回包通道）**：
     - 取出并删除 `_pendingRequests.get(requestId)`；若未命中（超时/已取消/迟到包）**直接丢弃并返回**（绝不落入 Push 监听器）。
     - 清理超时定时器与 `abort` 监听。
     - 若 `msgData instanceof MsgCommonError`：用 `_getResponseErrorCode(sData)` 提取 `errorCode`；非 `suppressErrorToast` 且 `errorCode` 存在且不为 `Common_RequestTooFrequent_0001` 时调 `onServerError(errorCode)`；`reject(NetworkRequestError("server_error", { errorCode, response: sData, ... }))`。
     - **响应消息名守卫**：若 `msgName !== entry.msgName`（纵深防御，与服务端 `ExpectedMsgFieldNumber` 守卫形成双保险），打 `Logger.error(...)` 并 `reject(NetworkRequestError("server_error", { msgName: entry.msgName, requestId, response: sData }))`。
     - 若 `sData == null`：`reject(NetworkRequestError("server_error", { response: null, ... }))`。
     - 用 `_getResponseErrorCode(sData)` 提取 `errorCode`：
       - 若非 0：非 `suppressErrorToast` 且非 `MsgMpwCommonHandleBoot` 且不为 `Common_RequestTooFrequent_0001` 时调 `onServerError(errorCode)`；`reject(NetworkRequestError("server_error", { errorCode, response: sData, ... }))`。
       - 否则：`resolve(sData)`。
     - **直接 `return`，绝不转发给 `addListeners`（Push 监听器）**。
   - **当 `requestId === 0`（Push 通道）**：
     - 维持既有 `addListeners` 分发逻辑（保留对主动推送错误如 `MsgCommonError` / `MsgRlwLevelClearValidated` 的 `onServerError` 提示检查，同样改用 `_getResponseErrorCode(sData)`）。
9. **过渡与清理**：M1–M8 期间保留 `@deprecated export function send(...)`（内部调用 `connection.sendFrame(0, encodedPayload)`，后端 `StrictRequireRequestId = false` 放行），**M9 全量迁完后彻底删除公开 `send()`**。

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
> **共享更新函数准则**：凡是既能通过 `request()` 拿到回包、也能通过 Push 收到的消息，一律抽取单一纯函数 `applyMsgXxx(data)`，在 `async` Gateway 方法拿到回包后与 Push 监听回调中共同调用（`requestId !== 0` 不走 Push，因此发起端与他端都严格只更新一次）。

### 5.3 `ReadResource` 单一状态机升级规范（收编 `fetchData` 并退役 `CachedDataAccessor`）
修改 `src/auxiliaryTypes/ReadResource.ts`（删除双状态机互搏与 `setCommitHooks` 倒挂设计；M1–M8 期间暂保留互斥旧 `{ accessor }` 分支与 `src/auxiliaryTypes/CachedDataAccessor.ts` 供未迁移域编译通过，**M9 一次性移除旧分支并删除 `CachedDataAccessor.ts`**）：

1. **统一配置项签名**（原生模式，供已迁移的 79 处 `ReadResource` 使用）：
   ```ts
   export interface MemoryReadResourceFetchOptions<KeyType, DataType, CacheKey extends ReadResourceKey = ReadResourceKey> {
       readonly fetchData        : (key: KeyType, signal: AbortSignal) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
       readonly normalizeKey?    : (key: KeyType) => CacheKey;
       readonly normalizeData?   : (data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
       readonly dataExpireTime?  : number;    // 默认 999999（秒）
       readonly maxRetryCount?   : number;    // 默认 5
       readonly retryDelayMs?    : number;    // 默认 1000（指数退避基数）
       readonly shouldRetry?     : (error: unknown) => boolean;
       readonly getRetryDelayMs? : (attempt: number, baseDelayMs: number) => number; // 便于单测注入确定性延迟
       readonly onCommitted?     : (key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => void; // 仅在快照提交完成后触发，用于过渡期旧 Egret 通知
   }
   ```
   `LayeredReadResourceOptions` 同理直接接收 `fetchData`、`dataExpireTime?`、`maxRetryCount?`、`retryDelayMs?`、`shouldRetry?`、`getRetryDelayMs?`、`onCommitted?`（与现有 `getVersion` / `isLocalFresh` / `readLocal` / `writeLocal` / `hydrateStaleLocal` / `returnNullOnMissingVersion` 同处单一对象）。
2. **单一状态机核心不变量**：
   - 唯一快照表 `_snapshotDict`、唯一代际表 `_generationDict`（配合 `_clearEpoch` 做全量 ABA 保护，防止不接受 `AbortSignal` 的 HTTP 请求如 `GameConfigResource` 的 `Helpers_AssetLoader.fetchBinary` 在 `abortPending` 或 `clearMemory` 后迟到 resolve/reject 污染后续请求）、唯一在途管线 `_inFlightDict`；
   - 每个在途 key 持有唯一 `AbortController`，在 `abortPending(key)`、外部 `setData(key)`（如 Push 热更新到达）或 `clearMemory()` 时统一 `controller.abort()`，覆盖预检/IDB 与网络请求全阶段；
   - **强类型 `KeyType` 直传**：`fetchData(key, signal)` 直接接收原始 `KeyType`，复合键资源（如 `campaigns/mains/Provider.ts` 的 `CampaignMapKey`、`rogueLike/mains/Provider.ts` 的 `RogueLikeLevelMapKey`）不再需要在 `reqData` 中反解字符串，顺手删除 `_parseCampaignMapKey` / `_parseLevelMapKey`；
   - **单一写入与提交流水线**：`fetchData` resolve 且校验 `_isPipelineCurrent` 通过后，按严格顺序执行一次：`normalizeData` → 写入 `_snapshotDict` + `hub.notify` → `LayeredReadResource.writeLocal` → `onCommitted`（若有），绝不双倍 `setData` / 双倍 `revision++` / 自 abort；
   - 原生 `fetchData` 模式彻底移除原 `CachedDataAccessor.getData()` 中与 `15s` RPC 超时冲突的 `> 10s` 陈旧请求重发补丁。
   - **非 `ReadResource` 写入/变更/Store 类 RPC**（如登录、改资料、聊天、邮件、广播、房间操作、战局操作）：`Gateway` 在 `request()` resolve 与 Push（`requestId === 0`）回调中复用同一纯函数 `applyMsgXxx(data)`。
3. **默认瞬态重试 + 指数退避 + Jitter**：
   ```ts
   function defaultShouldRetry(error: unknown): boolean {
       if (!(error instanceof Networks_Manager.NetworkRequestError)) {
           return false;
       }
       if (error.kind === "timeout") {
           return true;
       }
       if (error.kind === "server_error") {
           return (error.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0000)
               || (error.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001);
       }
       return false;
   }

   function defaultGetRetryDelayMs(attempt: number, baseDelayMs: number): number {
       const expDelay = Math.min(8_000, baseDelayMs * (2 ** (attempt - 1)));
       const jitter   = 0.75 + 0.5 * Math.random();
       return Math.round(expDelay * jitter);
   }
   ```
   - `attempt` 从 `1` 到 `maxRetryCount`（默认 `5`）；指数退避 + jitter 消除多 key 并发触发限流后的惊群效应。
   - 其他确定性业务错误、`not_connected`、`disconnected`、`aborted` 立即进入终态 `status: "error"`（`aborted` 按既有语义走 `idle`/`ready`）且 resolve `null`，绝不再连发 6 次请求。
4. **7 处空 `reqData` Barrier 的拆除计划**（这些 Barrier 仅因旧批量 `send()` 无 Promise 而存在）：
   - **M2（1 处）**：`NormalMapModel._briefDataArrayAccessor`（直接 `await` `getBriefDataArray`）；
   - **M6（1 处）**：`RwModel._replayInfoArrayAccessor`（直接 `await` `getReplayInfoArray`）；
   - **M7（3 处）**：`SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；
   - **M8（2 处）**：`RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。
5. **过渡与测试影响**：
   - M1–M8 期间 `createMemoryReadResource` / `createLayeredReadResource` 支持互斥旧 `{ accessor }` 选项以保障未迁移 Model 编译通过；**M9** 删除旧 `{ accessor }` 分支、`ReadResourceController.updateOnRequestFailed`、`DomainReadModelRegistry.registerBarrierAccessor`，删除整个 `src/auxiliaryTypes/CachedDataAccessor.ts`（并移除 `src/internal.ts` L92 导出），将 `tests/cached-data-accessor.test.mjs` 核心用例并入 `tests/read-resource.test.mjs`。
   - **生命周期与 ReadModel 测试同步演进**：`tests/domain-read-models-lifecycle.test.mjs` 目前强断言 `79 ReadResources + 7 BARRIER_MANIFEST + 4 list stores = 90`、`publicCount === 62`、`userCount === 28` 及 `totalAccessors === 86`，且在 `autoConnectNetwork: false`（无连接）下调用 `load(key, true)` 断言 `isFetching === true`，并在 L866–L889 有独立的 `Campaigns` / `RogueLike` Barrier 断线 abort 用例。迁到 `request()` 后无连接会立即 reject `"not_connected"`，因此 **M2** 须为该测试注入已连接的 mock WebSocket（使请求保持在途直至触发 `NetworkDisconnected`），并逐里程碑递减 `BARRIER_MANIFEST`（7 → M2: 6 → M6: 5 → M7: 2 → M8/M9: 0；`entries.length` 90 → 89 → 88 → 85 → 83；`publicCount` 62 → 61 → 60 → 59 → 58；`userCount` 28 → 28 → 28 → 26 → 25；旧 `CachedDataAccessor` 计数 86 → 79 → M9 退役后改验 `ReadResource` 数量为 79），同时同步改写该文件 `MsgUserLogout` 用例中直接调用的旧 Barrier 双步注水（`NormalMapModel` 在 M2、`RwModel` 在 M6、`SpmModel`/`MeModel` 在 M7）并随 M7/M8 拆除 L866–L889 的对应 Barrier 断线用例。以下直接调用 `updateOnFailedMsg*` 或 mock Proxy 的单测也须在对应里程碑同步改写：`tests/auth-user-store.test.mjs`（M2）、`tests/broadcast-changelog-store.test.mjs`（M3）、`tests/domain-read-models-m3.test.mjs`（M2/M6）、`tests/domain-read-models-m4.test.mjs`（M4/M5）、`tests/domain-read-models-m5.test.mjs`（M3/M7）。

### 5.4 Gateway 方法分层、查询通知时序与过渡模板
Gateway 方法按是否服务 `ReadResource` 分为两类：
- **变更 / Store 类 RPC**（如 `login`、`setNickname`、`addMessage`）：`request()` 返回后调用共享 `applyMsgXxx(data)`，按需派发旧 `Msg*` 通知并返回 `data`；
- **`ReadResource` 查询类 RPC**（如 `getBriefData`、`getUserPublicInfo`）：**只做纯网络请求并返回 `data`，严禁在返回前派发旧 `Msg*` 通知**（状态写入 + `normalizeData` + `writeLocal` 由 `ReadResource` 唯一执行一次）。若仍存在旧 Egret 面板监听对应查询通知，须在 `ReadResource` 的 `onCommitted` 钩子（或下方 `@deprecated reqXxx` 包装内写完状态后）派发；无监听方的查询通知直接清理。

```ts
// 1. 变更 / Store 类纯净 async API（供 Model / AppCore / 未来 React 调用，失败直接 reject NetworkRequestError）
export async function login(
    account       : string,
    rawPassword   : string,
    isAutoRelogin : boolean,
    options?      : Networks_Manager.RequestOptions,
): Promise<Networks_Manager.ResponseMapping["MsgUserLogin"]> {
    const data = await Networks_Manager.request("MsgUserLogin", {
        account       : account,
        password      : Helpers_Sha1Generator.b64_sha1(rawPassword),
        isAutoRelogin : isAutoRelogin,
    }, options);
    Users_Model.applyOnMsgUserLogin(data);
    Notifications_Dispatcher.dispatch("MsgUserLogin", { msg : data }); // 旧 Egret 面板退场后删除
    return data;
}

// 2. ReadResource 查询类纯净 async API（严禁在返回前 dispatch 旧 Msg* 通知！）
export async function getBriefData(
    normalMapId : number,
    options?    : Networks_Manager.RequestOptions,
): Promise<Networks_Manager.ResponseMapping["MsgNormalMapGetBriefData"]> {
    return await Networks_Manager.request("MsgNormalMapGetBriefData", {
        normalMapId : normalMapId,
    }, options);
}

// 3. 2 行过渡薄包装（专供旧 Egret 面板；杜绝触发 window.unhandledrejection）
/** @deprecated Legacy Egret panel wrapper; remove after React migration. */
export function reqLogin(account: string, rawPassword: string, isAutoRelogin: boolean): void {
    void login(account, rawPassword, isAutoRelogin).catch(() => {});
}

// 4. 仅针对下方 5 个仍被旧 Egret 面板监听的 Msg*Failed，在薄包装的 .catch 内精确派发：
/** @deprecated Legacy Egret panel wrapper; remove after React migration. */
export function reqSetDiscordInfo(discordInfo: UserDiscordInfoJson): void {
    void setDiscordInfo(discordInfo).catch((error) => {
        if ((error instanceof Networks_Manager.NetworkRequestError)
            && (error.kind === "server_error")
            && (error.response != null)
        ) {
            Notifications_Dispatcher.dispatch("MsgUserSetDiscordInfoFailed", {
                msg : error.response as Networks_Manager.ResponseMapping["MsgUserSetDiscordInfo"],
            });
        }
    });
}
```

### 5.5 17 个 `*Proxy.ts -> *Gateway.ts` 重命名全量清单
> **注意**：`src/internal.ts` 导出顺序受 eager 依赖关系及 `tests/internal-modules.test.mjs` 约束，重命名时必须**原地替换（保持行号位置不变）**。

| 里程碑 | 旧文件路径 | 旧 `src/internal.ts` 行号与导出名 | 新文件路径 | 新导出名 |
| :---: | :--- | :--- | :--- | :--- |
| M2 | `src/users/Proxy.ts` | L635 `Users_Proxy` | `src/users/Gateway.ts` | `Users_Gateway` |
| M2 | `src/normalMap/model/NormalMapProxy.ts` | L470 `NormalMap_Model_NormalMapProxy` | `src/normalMap/model/NormalMapGateway.ts` | `NormalMap_Model_NormalMapGateway` |
| M2 | `src/timer/TimerProxy.ts` | L552 `Timer_TimerProxy` | `src/timer/TimerGateway.ts` | `Timer_TimerGateway` |
| M2 | `src/common/model/CommonProxy.ts` | L259 `Common_Model_CommonProxy` | `src/common/model/CommonGateway.ts` | `Common_Model_CommonGateway` |
| M3 | `src/mail/model/MailProxy.ts` | L425 `Mail_Model_MailProxy` | `src/mail/model/MailGateway.ts` | `Mail_Model_MailGateway` |
| M3 | `src/leaderboard/model/LeaderboardProxy.ts` | L413 `Leaderboard_Model_LeaderboardProxy` | `src/leaderboard/model/LeaderboardGateway.ts` | `Leaderboard_Model_LeaderboardGateway` |
| M3 | `src/gm/model/GmProxy.ts` | L376 `Gm_Model_GmProxy` | `src/gm/model/GmGateway.ts` | `Gm_Model_GmGateway` |
| M4 | `src/multiCustomRoom/model/McrProxy.ts` | L445 `MultiCustomRoom_Model_McrProxy` | `src/multiCustomRoom/model/McrGateway.ts` | `MultiCustomRoom_Model_McrGateway` |
| M4 | `src/multiFreeRoom/model/MfrProxy.ts` | L450 `MultiFreeRoom_Model_MfrProxy` | `src/multiFreeRoom/model/MfrGateway.ts` | `MultiFreeRoom_Model_MfrGateway` |
| M4 | `src/coopCustomRoom/model/CcrProxy.ts` | L268 `CoopCustomRoom_Model_CcrProxy` | `src/coopCustomRoom/model/CcrGateway.ts` | `CoopCustomRoom_Model_CcrGateway` |
| M5 | `src/multiRankRoom/model/MrrProxy.ts` | L464 `MultiRankRoom_Model_MrrProxy` | `src/multiRankRoom/model/MrrGateway.ts` | `MultiRankRoom_Model_MrrGateway` |
| M5 | `src/multiMatchRoom/model/MmrProxy.ts` | L456 `MultiMatchRoom_Model_MmrProxy` | `src/multiMatchRoom/model/MmrGateway.ts` | `MultiMatchRoom_Model_MmrGateway` |
| M6 | `src/multiPlayerWar/model/MpwProxy.ts` | L461 `MultiPlayerWar_Model_MpwProxy` | `src/multiPlayerWar/model/MpwGateway.ts` | `MultiPlayerWar_Model_MpwGateway` |
| M6 | `src/watchWar/model/WwProxy.ts` | L841 `WatchWar_Model_WwProxy` | `src/watchWar/model/WwGateway.ts` | `WatchWar_Model_WwGateway` |
| M6 | `src/replayWar/model/RwProxy.ts` | L482 `ReplayWar_Model_RwProxy` | `src/replayWar/model/RwGateway.ts` | `ReplayWar_Model_RwGateway` |
| M7 | `src/singlePlayerMode/model/SpmProxy.ts` | L489 `SinglePlayerMode_Model_SpmProxy` | `src/singlePlayerMode/model/SpmGateway.ts` | `SinglePlayerMode_Model_SpmGateway` |
| M7 | `src/mapEditors/models/MeProxy.ts` | L430 `MapEditor_Models_MeProxy` | `src/mapEditors/models/MeGateway.ts` | `MapEditor_Models_MeGateway` |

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
| **删除** | `MsgRlwSaveWarFailed` | M8 | 真实调用方为 `SpwTopPanel.ts:326` / `SpwWarMenuPanel.ts:175`（而非 `Provider`），须同步迁移至 `Provider` 编排或在 `Gateway.saveWar` `catch` 中执行 `clearPendingSaveWarPayload()` 与 `GrainUser_Rlw_0047` 的 `A1036` 弹窗恢复后再删除（并更新 `tests/roguelike-m6-regression.test.mjs`） |
| **删除** | `MsgRlwSubmitLevelClearFailed` | M8 | 真实调用方为 `AutoWarOpManager.ts:175`（而非 `Provider`），须同步迁移至 `Provider` 编排或在 `Gateway.submitLevelClear` `catch` 中执行 `closeBlock()` / `_isAwaitingValidation = false` 与 `NmhRlw_0024` 的 `A1036` 弹窗恢复后再删除（并更新 `tests/roguelike-m6-regression.test.mjs`、`tests/single-player-dual-wars.test.mjs`） |
| **删除** | `MsgRlwConfirmLevelClearFailed` | M8 | 无人监听 |

> 删除每条 `Msg*Failed` 时，须同步移除 `src/notifications/Mapping.ts` 中对应的类型映射。

---

## 6. 里程碑拆分与详细执行计划（M1–M9）

### 6.1 里程碑总览与体量核对

| 里程碑 | 主题 | 后端 `Nmh` | 前端 `send` | 前端 `ReadResource`（79 升级 + 删 7 Barrier） | 重命名 `Proxy→Gateway` | 状态 |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **M1** | 4B 帧头 + Proto + 错误码 + 服务端消息号守卫 + `ReadResource` 单一状态机底座 | 0 | 0 | 0 | 0 | `[ ]` |
| **M2 ⭐** | 样板域闭环：`Users` + `NormalMap`/`MapManagement` + `Misc`（**评审停靠点**） | 53 | 54 | 12 + 删 1 Barrier | 4 | `[ ]` |
| **M3** | 基础业务域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GameMaster` | 28 | 27 | 5 | 3 | `[ ]` |
| **M4** | 自定义/自由/协作房间域：`Mcr` + `Mfr` + `Ccr` | 45 | 45 | 12 | 3 | `[ ]` |
| **M5** | 排位/匹配/锦标赛域：`Mrr` + `Mmr` + `AutoTourney` + `AutoTourneyRoom` | 42 | 42 | 13 | 2 | `[ ]` |
| **M6** | 多人战局/观战/录像域：`Mpw` + `Ww` + `Replay` | 30 | 30 | 15 + 删 1 Barrier | 3 | `[ ]` |
| **M7** | 单人/地图编辑/战役域：`Spm` + `Me` + `Campaign` + `CampaignManagement` | 44 | 44 | 14 + 删 3 Barrier | 2 | `[ ]` |
| **M8** | RogueLike 域：`RogueLike` + `RlwManagement` | 38 | 38 | 8 + 删 2 Barrier | 0 | `[ ]` |
| **M9** | 最终收口：强校验 `requestId > 0`、删 `send()`、退役 `CachedDataAccessor.ts`、全量验收 | 0 | 0 | 0 | 0 | `[ ]` |
| **合计** | **全仓覆盖核对** | **280** | **280** | **79 + 删 7 Barrier = 原 86** | **17** | — |

> 说明：后端 `gameMaster/`（10）的全部 10 个 handler 均已接入 `NmhPublics.cs`，其中后端多出 2 个前端未调用的 handler（`NmhGmGenerateReplayStatistics`、`NmhGmSetUserPassword`）；前端 `GmProxy.ts`（9）则多出 1 个后端无 handler 的孤儿请求 `MsgGmDeleteSpmAllScoreAndReplay`（`src/users/views/UserGameManagementPanel.ts` L74 的 `_btnDeleteAllSpmRank` 仍在调用 `Gm_Model_GmProxy.reqGmDeleteSpmAllScoreAndReplay()`，M3 从该面板 `_updateGroupButtons()` / `_setUiListenerArray()` 移除该无效按钮展示与点击回调——无需修改 `.exml`——后一并清理该孤儿请求），因此 `10 - 2 + 1 = 9`。前端 `Users`（28）多出的 1 个因 `reqLogin` 与 `reqRawLogin` 共用 `MsgUserLogin`；后端 `misc`（5）对应前端 `gameConfigs`（1）+ `Timer`（1）+ `Common`（3）；后端 `multiPlayerWar`（23）对应前端 `Mpw`（13）+ `Ww`（10）；后端 `normalMap`（6）+ `mapManagement`（15）对应前端 `NormalMap`（21）。

---

### 6.2 逐里程碑施工卡片

#### M1 · 4B 帧头 + Proto + 错误码 + 前后端核心底座
- **目标与边界**：完成 4 字节小端帧头协议、业务 proto 字段、错误码以及前后端通用底座（含服务端 `ExpectedMsgFieldNumber` 守卫与前端 `ReadResource` 原生 `fetchData` 单一状态机）；不迁移任何具体业务域（全部旧业务接口仍通过过渡适配正常运行）。
- **三仓改动清单**：
  - `TinyWarsExternals`：
    - `utils/ProtoGenerator/protoSrc/CommonProto.proto`：**仅**新增 `MsgUserGetPublicInfoArray.S.userPublicInfoArray = 3`（不改 `MessageContainer`，不改 `ProtoGenerator/index.ts`），直接运行 `& $env:ComSpec /c publish.bat`。
    - `utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts`：末尾追加 `NetService_OnWebSocketReceived_0000/0001/0002` 并 `publish.bat`。
  - `TinyWarsGameServerCs`：
    - 新增 `Twgs.Common/src/Net/ReplyTarget.cs`。
    - 修改 `Twgs.Common/src/Net/NetPacket.cs`（4 字节预留零值帧头、$O(1)$ `TryReadFirstFieldNumber` 记录 `msgFieldNumber`、`withRequestId` 拷贝写前 4 字节小端 `uint32`，严禁原地修改缓存 `bytes`）。
    - 扩展 `Twgs.Common/src/Net/INetService.cs` 与 `Twgs.MainServer/src/Net/NetService.cs`（`ReplyTarget` 重载且严禁跨 `userId` 补发、保留纯推送单连接/多连接重载、帧长 `< 4` 守卫与 `BinaryPrimitives.ReadUInt32LittleEndian` $O(1)$ 读取 `requestId`、限流直接携带 `requestId`、在 TouchSocket 容器注册 `NetService` 单例或暴露内部方法供嵌套插件共享 `_pendingReplies`、`StrictRequireRequestId = false`、`_pendingReplies` 存 `ExpectedMsgFieldNumber` 并在 `_sendToConnection` 强制校验、`try/catch/finally` 均校验 `getConnection(connectionId) is not null`、`OnWebSocketClosed` 清理）。
    - `Twgs.MainServer/src/netMessageHandler/NmhPublics.cs`：新增 `ReplyTarget` 重载入口，未迁移 handler 暂通过 `replyTarget.ConnectionId` 过渡调用。
  - `TinyWarsClientInVite`：
    - 修改 `src/Logger.ts`：新增 `checkIsLogEnabled()`。
    - 修改 `src/networks/WebsocketConnection.ts`：`sendFrame(requestId, payload)`、收包预读 4B 小端 `requestId` + `shouldDecodeRequestId` 迟到包零解码丢弃 + `Logger.checkIsLogEnabled()` 守卫 `msgData?.toJson()`。
    - 修改 `src/networks/Manager.ts`：`NetworkRequestError`、`RequestOptions`、`RequestMapping`、`request()`、`requestId` 自增与回绕、断线 fail-fast、RPC/Push 分流、`_getResponseErrorCode(sData)` 直接调 `getErrorCode()`（禁用 `sData.toJson()`）；保留 `@deprecated send()`（写 4B `0` 帧头）。
    - 修改 `src/auxiliaryTypes/ReadResource.ts`：在 `createMemoryReadResource` / `createLayeredReadResource` 新增原生 `fetchData` 单一状态机分支（唯一快照/代际/ABA 防护、每 key `AbortController`、强类型 `KeyType` 直传、`normalizeData -> 快照 -> writeLocal -> onCommitted` 单次提交链、默认瞬态重试 + 指数退避 + jitter、移除旧 `> 10s` 陈旧重发补丁）；暂留互斥旧 `{ accessor }` 过渡分支与 `CachedDataAccessor.ts`。
    - （可选）`src/lang/ErrorText.ts`：可按需补充 `NetService_OnWebSocketReceived_0000/0001/0002` 的友好文案映射（未补充时回退默认错误码提示）。
- **验证命令与通过标准**：
  - 人工核对 `ProtoGenerator\publish.bat` / `ErrorCodeGenerator\publish.bat` 完整输出及 diff（确认 `MsgUserGetPublicInfoArray/S` 新增字段 `3`，`MessageCodes.ts`、`MessageContainer.ts`、`MessageContainerAccessor.cs` 无 `requestId` 字段）。
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；运行外部临时 .NET 单测验证 `NetPacket` 4B 预留头、`withRequestId` 拷贝不污染原缓存包（`0`/小值/`uint.MaxValue`）、`TryReadFirstFieldNumber`（1–5B varint/空包/畸形包）以及 `_sendToConnection` 的 `ExpectedMsgFieldNumber` 错包拦截与 `MsgCommonError` 放行。
  - 客户端：`npm run check`；适配 `tests/infra-batch1.test.mjs` / `tests/network-lang-store.test.mjs` 中 mock WebSocket 帧的 4B 帧头，并更新运行 `tests/notifications-dispatcher.test.mjs`、`tests/cached-data-accessor.test.mjs`、`tests/read-resource.test.mjs`（新增覆盖：4B 帧头编解码、迟到包零解码跳过 `MessageContainer.decode`、`request()` 成功/业务 reject/`MsgCommonError`/限流/断线 fail-fast/超时/`AbortSignal`/Push 不双触发/`uint32` 回绕跳过 0/`getErrorCode()` 无 `toJson()` 调用、`ReadResource` 原生 `fetchData` 单一状态机 + ABA 保护 + 瞬态重试指数退避与确定性误差不重试 + `onCommitted` 时序）。

#### M2 · ⭐ 样板评审停靠点：`Users` + `NormalMap`/`MapManagement` + `Misc`（53 Nmh / 54 send / 12 ReadResource + 删 1 Barrier / 4 重命名）
- **目标与边界**：完整跑通最有代表性的两类样板域——`Users`（登录/重连/多端同步/附带 9 推送/`MsgUserGetPublicInfoArray` 直返数组）与 `NormalMap`（缓存 `NetPacket`/`LayeredReadResource`/设计师推送）+ 基础 `Misc`（`Timer` 心跳超时 `8_000 ms`、`Common`、`GameConfigs`），**完成后停下来交用户验收 API 手感与代码风格，确认后再推进 M3–M8**。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `IGrainUser`（17 exe，含 `exeUserGetPublicInfo`/`exeUserGetBriefInfo` 升级 `ReplyTarget?` 及新增 `getEncodedUserPublicInfo()`——注意不能直接复用缓存带 4B 头 + `MessageContainer` 的 `_encodedMsgUserGetPublicInfo.bytes`，须抽共用 `_generateUserPublicInfo()` 或独立维护 `byte[]? _encodedUserPublicInfo` 并在全部 14 处同步失效）、`GrainUser`（登录附带 9 推送在 M2 中仅 `exeMmGetReviewingMaps` 改为 `new ReplyTarget(replyTarget.ConnectionId, 0)`，其余 8 处暂传 `replyTarget.ConnectionId`，待 M3 迁 2 处、M5 迁 6 处；多端同步用 `send(this._userId, pkt, replyTarget)`）。
    - `IGrainNormalMap`（13 exe）、`IGrainNormalMapManager`（5 exe，`exeMmGetReviewingMaps` 升级 `ReplyTarget?`，非 `exe` 方法 `sendAllEnabledBriefDataVersions` 升级 `ReplyTarget`）；保留 4 处缓存 `NetPacket`。
    - **前置依赖同步升级（消除跨里程碑编译/漏回包阻塞）**：
      - `IGrainLbMrwRank.exeCommonGetRankList`（供 `misc/NmhCommonGetRankList` 调用，且这是 `IGrainLbMrwRank` 唯一 `exe*` 方法；保留 `_encodedRankList` 缓存）；
      - `IGrainReplayManager.exeCommonGetCoStatistics`（供 `misc/NmhCommonGetCoStatistics` 调用，保留 `_encodedMsgCommonGetCoStatistics` 缓存）；
      - 4 处后续里程碑调用 `IGrainUser` 的 `Nmh` 临时适配传 `new ReplyTarget(connectionId, 0)` 保障 M2 编译通过：`NmhGmAddUserMedal`、`NmhGmSetUserPrivilege`（L124 附带推 `exeUserGetPublicInfo` 永久保持 `0`）、`NmhMpwWatchGetOngoingWarIdArray`、`NmhCampaignValidateWar`（后 3 者在 M3/M6/M7 升级为真实 `replyTarget`）。
    - `Nmh` 目录：`user/`（27，含 `NmhUserGetPublicInfoArray` 直返数组改造）、`normalMap/`（6）、`mapManagement/`（15）、`misc/`（5）。
  - `TinyWarsClientInVite`：
    - `src/internal.ts` 原位重命名：`Users_Proxy -> Users_Gateway`、`NormalMap_Model_NormalMapProxy -> NormalMap_Model_NormalMapGateway`、`Timer_TimerProxy -> Timer_TimerGateway`、`Common_Model_CommonProxy -> Common_Model_CommonGateway` 并更新全仓与测试引用（同步更新 `tests/app-core-bootstrap.test.mjs`、`tests/auth-user-store.test.mjs`、`tests/domain-read-models-m3.test.mjs`；注：`tests/board-view-transform-storage.test.mjs` 与 `tests/single-player-dual-wars.test.mjs` 仅引用 M7 的 `SpmProxy`，不在 M2 修改）。
    - 全部 12 处 `ReadResource` 从 `{ accessor: new CachedDataAccessor({ reqData }) }` 升级为原生 `{ fetchData }` 单一状态机，且**查询型 Gateway 方法严禁在返回前派发旧 `Msg*` 通知**（仍在被监听的改挂 `onCommitted` 或 `@deprecated reqXxx` 提交后）。
    - `src/users/Gateway.ts`（`silentLogin` 须在 `catch` 中保留 5 个错误码 `ExeUserSilentLogin_0001/0002/0003`、`GrainUser_ExeUserSilentLogin_0000/0002` 清理 `SilentLoginToken` 后再 rethrow）+ `src/users/Model.ts`（3 `ReadResource`）+ `src/appSessions/AppCore.ts`（登录/静默登录/自动重连改 `async`/`await` + 防重入，移除 `MsgUserLoginFailed`、`MsgUserSilentLoginFailed` 全局监听；重连 `catch` 仅在 `server_error` 且非 `ExeUserLogin_DoExecute_0004` / `ExeUserSilentLogin_0000` 时 `_resetToLogin()`，遇到 `disconnected`/`timeout` 不清登录态）+ `src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts`（适配 `MsgUserGetPublicInfoArray` 直返数组）。
    - `src/normalMap/model/NormalMapGateway.ts` + `NormalMapModel.ts`（6 `ReadResource` 升级 + **拆除 `_briefDataArrayAccessor` Barrier**，直接 `await` `getBriefDataArray`，当 `neededNormalMapIdSet.size === 0` 时可跳过请求；保留 `MsgMapGetMapTag` 与 `MsgNormalMapGetBriefDataVersion` Push；无需为 `MsgNormalMapGetAllEnabledBriefDataVersions` 或 `MsgMmReviewMap` 保留 Push）。
    - `src/timer/TimerGateway.ts` + `TimerModel.ts`（心跳 `timeoutMs: 8_000`；**注意**：现行 `heartbeat()` 从未将 `_isHeartbeatAnswered` 置为 `false`，迁到 `request()` 后须捕获 rejection 避免 `unhandledrejection`，并明确超时是否触发重连，保持 `HEARTBEAT_INTERVAL_MS = 10_000` < 服务端 `_KeepAliveSecs = 20`）。
    - `src/common/model/CommonGateway.ts` + `CommonModel.ts`（1 `ReadResource`）。
    - `src/gameConfigs/Gateway.ts` + `Provider.ts`（2 `ReadResource`：`LatestVersionResource` 走网络 `request` + `suppressErrorToast: true`；`_gameConfigController` 走 HTTP `Helpers_AssetLoader.fetchBinary`，迁为 `fetchData` 且不传 `suppressErrorToast`，保留 ABA 防护）。
    - 更新 `tests/domain-read-models-lifecycle.test.mjs`：为断线 abort 测试挂载已连接 mock WebSocket（避免 `autoConnectNetwork: false` 下立即 reject `"not_connected"`），改写 `MsgUserLogout` 用例中 `NormalMapModel` 的旧 Barrier 双步注水，`BARRIER_MANIFEST` 计数 `7 -> 6`、`entries.length` `90 -> 89`、`publicCount` `62 -> 61`、`totalAccessors` `86 -> 85`。
    - 更新 `tests/auth-user-store.test.mjs`（L920–L922 `updateOnFailedMsgUserGet*`）与 `tests/domain-read-models-m3.test.mjs`（L539 `updateOnFailedMsgNormalMapGetBriefDataVersion` 及 `Common_Model_CommonProxy` / `NormalMap_Model_NormalMapProxy` mock，改为返回 Promise 的新 Gateway mock）。
    - 删除死 `Msg*Failed`（5）：`MsgUserLoginFailed`、`MsgUserSilentLoginFailed`、`MsgUserSetNicknameFailed`、`MsgUserSetAvatarIdFailed`、`MsgUserSetMapEditorAutoSaveTimeFailed`。
    - 保留过渡 `Msg*Failed`（3）：`MsgUserSetDiscordInfoFailed`、`MsgUserRequestEmailVerificationCodeFailed`、`MsgUserRequestPasswordVerificationCodeFailed`。
- **验证命令与通过标准**：
  - 服务端 `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`。
  - 客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/app-core-bootstrap.test.mjs` + `tests/auth-user-store.test.mjs` + `tests/domain-read-models-*.test.mjs` + `tests/network-lang-store.test.mjs` + `tests/infra-batch1.test.mjs`（以及本次重命名触及的测试）。
  - 实测/联调确认：登录附带 9 推送均 `requestId = 0`；双开标签页改昵称仅发起端收到 `requestId` 回包、另一端收到 Push 且无双倍更新；`NormalMap` 缓存包正常回填；`AppCore` 自动重连正常；后端无漏回包或 `ExpectedMsgFieldNumber` 不匹配 Error 日志。
  - **⭐ 停靠点**：向用户展示 M2 diff 要点，确认样板写法后再启动 M3。

#### M3 · 基础业务域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GameMaster`（28 Nmh / 27 send / 5 ReadResource / 3 重命名）
- **目标与边界**：迁移聊天/广播/更新日志/邮件/排行榜/GM 域，重点处理广播即响应、异步评图发包修复、`NmhGmUpdateReplayInfo` 0~N 回包改造与附带 `MsgChatUpdateReadProgress` 推送分离。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `IGrainChatMapReview`、`IGrainChatPrivate`、`IGrainChatPublicChannel`（补加 `ReplyTarget`，确保 `MsgChatAddMessage` 广播带 `replyTarget`，后续 `MsgChatUpdateReadProgress` **不传** `replyTarget` 走 `0` 推送）；**修复 `GrainChatMapReview.exeChatAddMessage`（L64–L79）**：把给发起者的 `send(requesterUserId, encodedResponse, replyTarget)` 提到同步路径并从异步委员广播 `Task.WhenAll` 中排除 `requesterUserId`，避免误触发 `0002`。
    - **前置依赖同步升级（消除跨里程碑 `0002`）**：
      - `IGrain{Mcr,Mfr,Ccr}Room.exeChatAddMessage` 与 `IGrainMpwWar.exeChatAddMessageToWarAndTeam` / `exeChatAddMessageToWarAndSelf`（供 `chat/NmhChatAddMessage` 分发；各自附带的 `MsgChatUpdateReadProgress` 均走 `0` 推送）；
      - `IGrain{Mcr,Mfr,Ccr,Mmr,Mrr}Room.exeGmDelete*Room`（供 `gameMaster/NmhGmDelete*Room` 调用）。
    - `IGrainBroadcastManager`（5 exe，`exeGetAllMessageIdArray` 升级 `ReplyTarget?`）、`IGrainChangeLogManager`（3 exe）、`IGrainMailManager`（3 exe，`exeMailGetAllMailArray` 升级 `ReplyTarget?`）、`IGrainLbSpmOverall`（2 exe，保留 `_encodedMsgDictForLbSpmOverallGetTopDataArray` 缓存）；`IGrainLbMrwRank` 已在 M2 升级（`GrainCampaignLeaderboard` 归属 M7，不在 M3）。
    - `Nmh` 目录：`chat/`（5，`NmhChatDeleteMessage` 广播传 `replyTarget`）、`broadcast/`（5）、`changeLog/`（3）、`mail/`（2）、`leaderboard/`（3）、`gameMaster/`（10；将 `NmhGmAddUserMedal`、`NmhGmSetUserPrivilege` 的 M2 临时 `ReplyTarget(..., 0)` 升级为真实 `replyTarget`，其中 `NmhGmSetUserPrivilege.cs:126` 附带推 `exeUserGetPublicInfo` **保持 `0`**；**改造 `NmhGmUpdateReplayInfo.cs`（L53–L64）**：校验通过并置 `isGenerating = true` 后立即回单次 ACK，再于后台执行循环并用 `try/finally` 重置 `isGenerating = false`）。
    - **跨里程碑过渡适配**：`mapEditor/NmhMeSubmitNormalMap.cs:157` 调 `actionForAddChatMessage.handle(...)` 在 M3 须立即改为传 `new ReplyTarget(connectionId, 0)` 以保障编译通过（M7 再换为 `new ReplyTarget(replyTarget.ConnectionId, 0)`）。
    - `GrainUser` 登录附带 2 处推送（`exeMailGetAllMailArray`、`exeGetAllMessageIdArray`）由 M2 暂传的 `replyTarget.ConnectionId` 切换为 `new ReplyTarget(replyTarget.ConnectionId, 0)`。
  - `TinyWarsClientInVite`：
    - `src/internal.ts` 原位重命名：`Mail_Model_MailProxy -> Mail_Model_MailGateway`、`Leaderboard_Model_LeaderboardProxy -> Leaderboard_Model_LeaderboardGateway`、`Gm_Model_GmProxy -> Gm_Model_GmGateway`（同步更新 `tests/app-core-bootstrap.test.mjs` 与 `tests/domain-read-models-m5.test.mjs`）。
    - 迁移 `src/chat/Gateway.ts`、`src/broadcasts/Gateway.ts` + `Provider.ts`（1 `ReadResource` 升为原生 `fetchData`）、`src/changeLogs/Gateway.ts`、`src/mail/model/MailGateway.ts`（保留 `MsgMailDeleteMail`、`MsgMailSetIsNew` 多标签页 Push）、`src/leaderboard/model/LeaderboardGateway.ts` + `LeaderboardModel.ts`（4 `ReadResource` 升为原生 `fetchData`）、`src/gm/model/GmGateway.ts`（同步在 `src/users/views/UserGameManagementPanel.ts` 的 `_updateGroupButtons()` / `_setUiListenerArray()` 移除 `_btnDeleteAllSpmRank` 按钮展示与 L74 点击回调——无需修改 `.exml`——后删除无后端 handler 的孤儿请求 `MsgGmDeleteSpmAllScoreAndReplay`、对应 listener 与 `Mapping.ts` 映射）。遵守查询型 Gateway 不提前派发旧通知原则。
    - 更新 `tests/broadcast-changelog-store.test.mjs`（L125–L145 `updateOnFailedMsgBroadcastGetMessageData`）与 `tests/domain-read-models-m5.test.mjs`（L1008 `updateOnFailedMsgLbSpmOverallGetRankInfo`）。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/chat-store.test.mjs` + `tests/mail-store.test.mjs` + `tests/broadcast-changelog-store.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M4 · 自定义/自由/协作房间域：`Mcr` + `Mfr` + `Ccr`（45 Nmh / 45 send / 12 ReadResource / 3 重命名）
- **目标与边界**：三套结构高度对称的多人房间域批量迁移，保留房间成员群发与 `_encodedMsg*GetRoomStaticInfo` 缓存复用。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `IGrainMcrManager`（3，含非 `exe` 方法 `createRoom`）/ `IGrainMcrRoom`（14，保留 1 缓存包）、`IGrainMfrManager`（3，含 `createRoom`）/ `IGrainMfrRoom`（14，保留 1 缓存包）、`IGrainCcrManager`（3，含 `createRoom`）/ `IGrainCcrRoom`（14，保留 1 缓存包）；说明：`exeChatAddMessage` 与 `exeGmDelete*Room` 已在 M3 完成升级。
    - **前置依赖同步升级（消除开战 `0002`）**：`IGrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 升级 `ReplyTarget`（`Msg{Mcr,Ccr,Mfr}StartWar.S` 带 `replyTarget`；附带推 `MsgMpwCommonBroadcastGameStart` 走 `0`）。
    - 错误路径调用 `sendRoomPlayerInfo(connectionId)` 以及 `exeDeletePlayer` 推给被踢玩家的 `Msg*ExitRoom` **保持 `requestId = 0`**；`_deleteRoom()` 不接收 `ReplyTarget`，天然走 `0` 推送。
    - `Nmh` 目录：`multiCustomRoom/`（15）、`multiFreeRoom/`（15）、`coopCustomRoom/`（15）。
    - 所有 `send(userIdSet, pkt, replyTarget)` 确保发起连接打标、同房其他玩家收 Push。
  - `TinyWarsClientInVite`：
    - `src/internal.ts` 原位重命名：`MultiCustomRoom_Model_McrProxy -> MultiCustomRoom_Model_McrGateway`、`MultiFreeRoom_Model_MfrProxy -> MultiFreeRoom_Model_MfrGateway`、`CoopCustomRoom_Model_CcrProxy -> CoopCustomRoom_Model_CcrGateway`（同步更新 `tests/app-core-bootstrap.test.mjs` 与 `tests/domain-read-models-m4.test.mjs`）。
    - 迁移 3 个 `*Gateway.ts` 与 `McrModel.ts`（4 `ReadResource`）、`MfrModel.ts`（4 `ReadResource`）、`CcrModel.ts`（4 `ReadResource`），均升为原生 `fetchData`（查询型 Gateway 不提前派发旧通知）；抽取共享 `applyMsg*` 供 RPC 与 Push 复用（保留 `Msg*GetJoinedRoomIdArray`、`Msg*GetRoomStaticInfo`、`Msg*GetRoomPlayerInfo`、`Msg*ExitRoom`、`Msg*DeleteRoom` Push）；更新 `tests/domain-read-models-m4.test.mjs` 中 MCR/MFR/CCR 对应的 `updateOnFailedMsg*` 断言（L227–L257）。
    - 删除死 `Msg*Failed`（3）：`MsgMcrCreateRoomFailed`、`MsgMcrGetRoomStaticInfoFailed`、`MsgMcrGetRoomPlayerInfoFailed`。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M5 · 排位/匹配/锦标赛域：`Mrr` + `Mmr` + `AutoTourney` + `AutoTourneyRoom`（42 Nmh / 42 send / 13 ReadResource / 2 重命名）
- **目标与边界**：排位/匹配/锦标赛域迁移，注意补齐 `IGrainMrrManager` / `IGrainMmrManager` 各 3 个缺失 `connectionId` 的 setter 方法、13 个 `ReplyTarget?` 双用途方法及 `GrainAutoTourney*` 内部附带回推隔离。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `IGrainMrrManager`（7 exe：补加 3 个 `ReplyTarget`，升级 3 个 `ReplyTarget?`）、`IGrainMrrRoom`（4；`exeGmDeleteMrrRoom` 已在 M3 升级）、`IGrainMmrManager`（7 exe：补加 3 个 `ReplyTarget`，升级 3 个 `ReplyTarget?`）、`IGrainMmrRoom`（4；`exeGmDeleteMmrRoom` 已在 M3 升级）。
    - `IGrainAutoTourneyManager`（5 exe，升级 2 个 `ReplyTarget?`，保留 1 缓存包）、`IGrainAutoTourney`（13 exe，升级 5 个 `ReplyTarget?`，保留 3 缓存包）、`IGrainAtrManager`（1）、`IGrainAtrRoom`（3）。
    - **附带推送隔离**：`GrainUser` 登录附带 6 个 `Mrr/Mmr` getter 由 M2 暂传的 `replyTarget.ConnectionId` 切换为 `new ReplyTarget(replyTarget.ConnectionId, 0)`；`GrainAutoTourney` **7** 处（L494 / L536 / L718 / L736 / L737 / L745 / L751）与 `GrainAutoTourneyManager` **5** 处（L173 / L174 / L204 / L205 / L246，含 `_exeAtGetPhaseInfo`）内部附带调用 `exeAtGet*` **必须传 `new ReplyTarget(replyTarget.ConnectionId, 0)`**；`Grain{Mrr,Mmr,Atr}Room.exe*SetBannedCoIdArray` 附带推 `Msg*GetRoomPublicInfo` 与循环内非请求者包均保持 `0`。
    - **顺手修复 `NmhAtSetBootTimer.cs:64` 拼写 Bug**：错误回包 `response.MsgAtSetName` 改为 `response.MsgAtSetBootTimer`。
    - `Nmh` 目录：`multiRankRoom/`（10）、`multiMatchRoom/`（10）、`autoTourney/`（18）、`autoTourneyRoom/`（4）。
  - `TinyWarsClientInVite`：
    - `src/internal.ts` 原位重命名：`MultiRankRoom_Model_MrrProxy -> MultiRankRoom_Model_MrrGateway`、`MultiMatchRoom_Model_MmrProxy -> MultiMatchRoom_Model_MmrGateway`（同步更新 `tests/app-core-bootstrap.test.mjs` 与 `tests/domain-read-models-m4.test.mjs`）。
    - 迁移 `MrrGateway.ts` + `MrrModel.ts`（2 `ReadResource`）、`MmrGateway.ts` + `MmrModel.ts`（2 `ReadResource`）、`autoTourneys/mains/Gateway.ts` + `Provider.ts`（7 `ReadResource`）、`autoTourneys/rooms/Gateway.ts` + `Provider.ts`（2 `ReadResource`），均升为原生 `fetchData`（查询型 Gateway 不提前派发旧通知）；更新 `tests/domain-read-models-m4.test.mjs` 中 MMR/MRR/ATR 对应的 `updateOnFailedMsg*` 断言（L395–L429）。
    - 保留 `MsgMrr/Mmr/AtrDeleteRoomByServer`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings`、`Msg{Mrr,Mmr}Set*`（含 `MsgMrrSetMaxConcurrentCount` 在 MRW 超时踢出时的主动推送）、`MsgAtRegister`、`MsgAtGetPhaseInfo/TourneyInfo/GlobalSettings/FullBracketInfo/FullMapInfo/UserArray/RegistrationInfo` 及登录附带 6 个 `Mrr/Mmr` Push。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M6 · 多人战局/观战/录像域：`Mpw` + `Ww` + `Replay`（30 Nmh / 30 send / 15 ReadResource + 删 1 Barrier / 3 重命名）
- **目标与边界**：迁移全仓最核心的多人战局操作链路（含 `Executor.executeAndRespond`、34 个操作执行器返回委托、`Common.postProcessMpwWarOperation` 与 AI 自动操作隔离）及观战、录像域。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `Twgs.Common/src/warOperations/executors/Executor.cs`、全部 **34 个操作执行器**（`utils/{Player,System,Unit}*.cs`：`Player*` 8 + `System*` 7 + `Unit*` 19）的 `executeAndRespond` 返回委托签名与 `Common.postProcessMpwWarOperation`（同步新增 `int? requesterUserId` 与 `ReplyTarget? replyTarget` 参数；L78 复用缓存包与 L100 新生成包两处）透传 `requesterUserId` 与 `replyTarget`（真人 `exeMpwExecuteWarOperation` 传入 `replyTarget`；`checkAndHandleAutoActionRecursively` 自动回合显式传 `null`，无需任何抑制即可物理隔离；按 `userId == requesterUserId ? replyTarget : null` 安全打标）。
    - **修复 `GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）**：移除 `Executor.executeAndRespond` 已回错后的第二次重复错包发送，并在 `Executor.sendResponseForError` 中补充设置 `responseData.WarId`（取 `war.getWarId()`）。
    - `IGrainMpwManager`（2；`create{Mcw,Ccw,Mfw}AndBroadcast` 已在 M4 升级）、`IGrainMpwWar`（20；`exeMpwCommonMarkGrid` 已有 `string connectionId` 直接升级 `ReplyTarget`；`exeChatAddMessage*` 已在 M3 升级；私有 `sendWatchOutgoingInfo` L1616 / `sendWatchIncomingInfo` L1642 同步升级为 `ReplyTarget?`）、`IGrainReplayManager`（2 剩余：`sendAllInfoVersions`、`exeReplaySetSelfRating`；`exeCommonGetCoStatistics` 已在 M2 升级；`exeGmUpdateReplayInfo` 无需 `ReplyTarget`；保留 `_encodedMsgReplayGetAllInfoVersions` 缓存）。
    - `Nmh` 目录：`multiPlayerWar/`（23，含将 `NmhMpwWatchGetOngoingWarIdArray` 的 M2 临时 `ReplyTarget(..., 0)` 升级为真实 `replyTarget`）、`replay/`（7）。
  - `TinyWarsClientInVite`：
    - `src/internal.ts` 原位重命名：`MultiPlayerWar_Model_MpwProxy -> MultiPlayerWar_Model_MpwGateway`、`WatchWar_Model_WwProxy -> WatchWar_Model_WwGateway`、`ReplayWar_Model_RwProxy -> ReplayWar_Model_RwGateway`（同步更新 `tests/app-core-bootstrap.test.mjs`、`tests/auth-user-store.test.mjs`、`tests/war-session-controller.test.mjs`、`tests/domain-read-models-m3.test.mjs`）。
    - 迁移 `MpwGateway.ts` + `MpwModel.ts`（7 `ReadResource`，保持 `MsgMpwCommonHandleBoot` Toast 豁免）、`WwGateway.ts` + `WwModel.ts`（3 `ReadResource`）、`RwGateway.ts` + `RwModel.ts`（5 `ReadResource` 升级 + **拆除 `_replayInfoArrayAccessor` Barrier**；全部 `ReadResource` 升为原生 `fetchData` 且查询型 Gateway 不提前派发旧通知；同步更新 `tests/domain-read-models-m3.test.mjs` L685–L690 `updateOnFailedMsgMpwCommonGetUnitStatistics` 与 `tests/domain-read-models-lifecycle.test.mjs`，改写 `RwModel` 的 `MsgUserLogout` 注水，`BARRIER_MANIFEST` `6 -> 5`、`entries.length` `89 -> 88`、`publicCount` `61 -> 60`、`totalAccessors` `85 -> 84`）。
    - 保留 `MsgMpwCommonBroadcastGameStart`、`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgReplayGetInfoVersion`、`MsgReplaySetSelfRating` Push（无需为 `MsgReplayGetAllInfoVersions` 保留 Push）。
    - 删除死 `Msg*Failed`（3）：`MsgMpwCommonContinueWarFailed`、`MsgMpwGetHalfwayReplayDataFailed`、`MsgMpwCommonGetUnitStatisticsFailed`。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/active-war-store.test.mjs` + `tests/war-session-controller.test.mjs` + `tests/domain-read-models-*.test.mjs` + 相关战局单测。

#### M7 · 单人/地图编辑/战役域：`Spm` + `Me` + `Campaign` + `CampaignManagement`（44 Nmh / 44 send / 14 ReadResource + 删 3 Barrier / 2 重命名）
- **目标与边界**：迁移单人模式、地图编辑器、战役玩法与管理域（注意大包保存/上传接口如 `SaveScw/Sfw/Srw`、`SubmitNormalMap`、`SetCampaignMapRawData` 可按需设 `timeoutMs: 30_000–60_000`）。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `IGrainCampaignManager`（4；私有 `_exeCmGetDesigningCampaignIdArray` L85 同步升级为 `ReplyTarget?`，L38 传 `(ReplyTarget?)null`）、`IGrainCampaign`（16；`exeCmCreateCampaignMap` L216 附带调 `exeCampaignGetMapTimestamp` 必须传 `new ReplyTarget(replyTarget.ConnectionId, 0)`）、`IGrainCampaignLeaderboard`（2，保留 2 缓存包）。
    - `NmhMeSubmitNormalMap`（L157）：将 M3 过渡适配的 `new ReplyTarget(connectionId, 0)` 更新为 `new ReplyTarget(replyTarget.ConnectionId, 0)`（严禁透传 `MsgMeSubmitNormalMap` 的 `RequestId`）；`sendMsgMeGetMapDataTimestamp` 保持 `0`。
    - `Nmh` 目录：`singlePlayerMode/`（13）、`mapEditor/`（6）、`campaign/`（11，含将 `NmhCampaignValidateWar` 的 M2 临时 `ReplyTarget(..., 0)` 升级为真实 `replyTarget`）、`campaignManagement/`（14）。
  - `TinyWarsClientInVite`：
    - `src/internal.ts` 原位重命名：`SinglePlayerMode_Model_SpmProxy -> SinglePlayerMode_Model_SpmGateway`、`MapEditor_Models_MeProxy -> MapEditor_Models_MeGateway`（同步更新 `tests/app-core-bootstrap.test.mjs`、`tests/board-view-transform-storage.test.mjs`、`tests/single-player-dual-wars.test.mjs`、`tests/war-session-controller.test.mjs`、`tests/domain-read-models-m4.test.mjs`）。
    - 迁移 `SpmGateway.ts` + `SpmModel.ts`（4 `ReadResource` 升级 + **拆除 `_dataArrayAccessor` Barrier**）、`MeGateway.ts` + `MeModel.ts`（2 `ReadResource` 升级 + **拆除 `_dataArrayAccessor` Barrier**）、`campaigns/mains/Gateway.ts` + `Provider.ts`（6 `ReadResource` 升级 + **拆除 `_campaignMapRawDataArrayAccessor` Barrier**，利用强类型 `KeyType` 直传顺手删除 `_parseCampaignMapKey`）、`campaigns/managements/Gateway.ts` + `Provider.ts`（2 `ReadResource`）；全部 `ReadResource` 升为原生 `fetchData` 且查询型 Gateway 不提前派发旧通知；同步更新 `tests/domain-read-models-m5.test.mjs`（L563–L566 `updateOnFailedMsgCampaignGetAllMapTimestampArray`）与 `tests/domain-read-models-lifecycle.test.mjs`（改写 `SpmModel`/`MeModel` 的 `MsgUserLogout` 注水，移除 L866–L889 的 Campaign Barrier 断线用例，`BARRIER_MANIFEST` `5 -> 2`、`entries.length` `88 -> 85`、`publicCount` `60 -> 59`、`userCount` `28 -> 26`、`totalAccessors` `84 -> 81`）。
    - 保留纯推送 `MsgCampaignGetScore` 及 `MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgCampaignValidateWar`、`MsgCmGetDesigningCampaignIdArray` Push（无需为 `MsgCampaignGetAllMapTimestampArray` 保留 Push）。
    - 保留过渡 `Msg*Failed`（1）：`MsgCampaignCreateWarFailed`（`CampaignCreateQuickSettingsPanel.ts` 仍在听）。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/single-player-dual-wars.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M8 · RogueLike 域：`RogueLike` + `RlwManagement`（38 Nmh / 38 send / 8 ReadResource + 删 2 Barrier / 0 重命名）
- **目标与边界**：迁移最后 1 个业务域，注意两阶段过关确认语义（`submitLevelClear` 仅代表入队成功，结果仍走 `MsgRlwLevelClearValidated` 纯推送）以及大包 `saveWar` / `submitLevelClear` / `setLevelMapRawData` 的超时放宽。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `IGrainRlwCampaignManager`（4；私有 `_exeRmGetDesigningCampaignIdArray` L90 同步升级为 `ReplyTarget?`，L41 传 `(ReplyTarget?)null`）、`IGrainRlwCampaign`（18；`exeRmCreateLevel` L272 附带调 `exeRlwGetMapTimestamp` 必须传 `new ReplyTarget(replyTarget.ConnectionId, 0)`）、`IGrainRlwLeaderboard`（1，保留 1 缓存包）、`IGrainRlwUser`（14）。
    - `Nmh` 目录：`rogueLike/`（22）、`rlwManagement/`（16）。
  - `TinyWarsClientInVite`：
    - 迁移 `src/rogueLike/mains/Gateway.ts` + `Provider.ts`（6 `ReadResource` 升级 + **拆除 `_levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor` 2 处 Barrier**，利用强类型 `KeyType` 直传顺手删除 `_parseLevelMapKey`，重连恢复 `recoverOnReconnect` 与存档/提交流程直接 `await` + `try/catch`）及 `src/rogueLike/managements/Gateway.ts` + `Provider.ts`（2 `ReadResource`）；全部 `ReadResource` 升为原生 `fetchData` 且查询型 Gateway 不提前派发旧通知；同步更新 `tests/domain-read-models-lifecycle.test.mjs`（移除 L866–L889 剩余的 RogueLike Barrier 断线用例，`BARRIER_MANIFEST` `2 -> 0`、`entries.length` `85 -> 83`、`publicCount` `59 -> 58`、`userCount` `26 -> 25`、`totalAccessors` `81 -> 79`）。
    - **迁移存档/通关提交失败恢复链（避免丢失 `closeBlock()` 与 `A1036` 弹窗）**：将真实调用方 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`（`saveWar`）与 `AutoWarOpManager.ts:175`（`submitLevelClear`）改为调用 `RogueLike_Mains_Provider` 编排的 `async` 方法（或在 `Gateway.saveWar` / `submitLevelClear` 的 `catch` 中直接调用 `Provider` 的 `clearPendingSaveWarPayload()` / `closeBlock()` / `_isAwaitingValidation = false` / `A1036` 弹窗恢复逻辑），并同步更新 `tests/roguelike-m6-regression.test.mjs` 与 `tests/single-player-dual-wars.test.mjs`。
    - 保留纯推送 `MsgRlwLevelClearValidated`（含 `MsgRlwLevelClearValidatedFailed`）与 `MsgRlwGetMapTimestamp`、`MsgRmGetDesigningCampaignIdArray` Push（无需为 `MsgRlwGetAllMapTimestampArray` 保留 Push）。
    - 保留过渡 `Msg*Failed`（1）：`MsgRlwStartLevelFailed`（`RlwCampPanel.ts` 仍在听）。
    - 删除死 `Msg*Failed`（4）：`MsgRlwStartRunFailed`、`MsgRlwSaveWarFailed`、`MsgRlwSubmitLevelClearFailed`、`MsgRlwConfirmLevelClearFailed`。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/roguelike-m4-sync.test.mjs` + `tests/roguelike-m5-ui.test.mjs` + `tests/roguelike-m6-regression.test.mjs` + `tests/roguelike-stage-branching.test.mjs` + `tests/domain-read-models-lifecycle.test.mjs`。

#### M9 · 最终收口与全量验收
- **目标与边界**：确认 280 Nmh / 280 send / 79 ReadResource + 删 7 Barrier（原 86 CachedDataAccessor）/ 17 重命名已 100% 完成后，**一次性拆除全部 M1–M8 过渡代码并退役 `CachedDataAccessor.ts`**，完成全仓门禁验收。
- **必做清理清单**：
  1. **服务端**：
     - `NmhPublics.cs` 移除全部过渡适配，签名统一为接收 `ReplyTarget`。
     - `NetService.cs` 将 `StrictRequireRequestId` 切换为 `true`（或直接移除开关，在 `ParseFrom` 之前硬编码强制校验 `requestId > 0`，否则回 `MsgCommonError(NetService_OnWebSocketReceived_0000)`）。
     - 确认全仓无多余 `connectionId` 旧重载残留（纯推送单连接 `send(in ConnectionIdType, NetPacket)`、多连接 `send(in IEnumerable<ConnectionIdType>, NetPacket)` 与 `IGrainUser.kickConnections` 保留）。
  2. **客户端**：
     - `src/networks/Manager.ts` **彻底删除公开 `send()`** 与 `getMessageName()`（全仓搜索 `Networks_Manager\.send\(` 归零）。
     - `src/auxiliaryTypes/ReadResource.ts` **彻底删除旧 `{ accessor }` 过渡分支**与 `ReadResourceController.updateOnRequestFailed`。
     - **退役 `CachedDataAccessor`**：删除 `src/auxiliaryTypes/CachedDataAccessor.ts`，并移除 `src/internal.ts` L92 的 `AuxiliaryTypes_CachedDataAccessor` 导出（全仓搜索 `CachedDataAccessor`、`reqData\s*:` 与 `updateOnFailedMsg` 归零）。
     - `src/appSessions/DomainReadModelRegistry.ts` **彻底删除 `registerBarrierAccessor`**。
     - 将 `tests/cached-data-accessor.test.mjs` 中仍适用的核心语义用例并入 `tests/read-resource.test.mjs` 后删除旧测试文件；同步更新 `tests/domain-read-model-registry.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（最终断言：83 项注册 / 58 public / 25 user / 79 `ReadResource` / 0 Barrier，同步移除 L370 `'updateOnRequestFailed'` 断言）、`tests/app-core-bootstrap.test.mjs`（L710–L713 `reqData`）、`tests/infra-batch1.test.mjs`（L151–L185 `manager.send`）、`tests/board-view-transform-storage.test.mjs`（L426–L468 `registerBarrierAccessor` / `updateOnRequestFailed`）、`tests/read-resource.test.mjs`、`tests/single-player-dual-wars.test.mjs` 等引用旧 API 或 `*Proxy` 的单测。
     - 全仓搜索确认 `*Proxy.ts` 文件数归零，仅余 **28** 个 `*Gateway.ts`（**27** 个网络 Gateway + **1** 个本地单人 `src/singlePlayerWars/LocalGateway.ts`）。
     - 全仓搜索确认 `Msg*Failed` 仅余已盘点的 6 个（5 个旧 Egret 面板过渡 + 1 个纯推送 `MsgRlwLevelClearValidatedFailed`）。
  3. **文档与技能同步**：按需更新 `TinyWarsClientInVite/AGENTS.md`（如有新增约定）及 `.agents/skills/` 相关说明；更新本文档 Section 7.1 勾选状态。
- **全量验证门禁**：
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`（区分既有 NuGet 警告与新错误）+ 外部临时 .NET 单测验证 `NetPacket` 4B 预留头与拷贝不污染缓存、`TryReadFirstFieldNumber`、`ExpectedMsgFieldNumber` 错包拦截、限流 $O(1)$ 读取与 `requestId == 0` 前置拒收。
  - 客户端：`npm run check`、`npm run build`、运行全部单测 `node --experimental-vm-modules --test tests/*.test.mjs`。
  - 关键联调回归清单：普通 1:1 RPC（4B 帧头）、迟到包零解码丢弃、缓存 `NetPacket`（地图原图/简报/用户信息/排行榜/房间静态信息）、全局限流与单接口限流返回带 `requestId` 的错误、登录附带 9 推送（`requestId = 0`）、`MsgUserGetPublicInfoArray` 直返数组、公聊/评图聊天广播 + `MsgChatUpdateReadProgress` 推送分离（含评图委员发言）、多人战局 `MsgMpwExecuteWarOperation`（迷雾多视角隔离 + AI 自动回合隔离）、同账号双开标签页同步、断线 fail-fast + 自动重连恢复、服务端零“Missing reply”及零 `ExpectedMsgFieldNumber` 不匹配 Error 日志。

---

## 7. 跨会话施工指南、进度跟踪与避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M1 · 4B 帧头 + Proto + 错误码 + 核心底座 | `[ ]` | — |
| M2 ⭐ · 样板域（`Users` + `NormalMap` + `Misc`） | `[ ]` | 完成后须先由用户验收样板风格 |
| M3 · 基础业务域（`Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM`） | `[ ]` | — |
| M4 · 自定义/自由/协作房间域（`Mcr`/`Mfr`/`Ccr`） | `[ ]` | — |
| M5 · 排位/匹配/锦标赛域（`Mrr`/`Mmr`/`At`/`Atr`） | `[ ]` | — |
| M6 · 多人战局/观战/录像域（`Mpw`/`Ww`/`Rw`） | `[ ]` | — |
| M7 · 单人/地图编辑/战役域（`Spm`/`Me`/`Campaign`/`Cm`） | `[ ]` | — |
| M8 · RogueLike 域（`RogueLike`/`RlwManagement`） | `[ ]` | — |
| M9 · 最终收口（强校验、删 `send()`、退役 `CachedDataAccessor.ts`、全量验收） | `[ ]` | — |

### 7.2 新会话启动提示词模板
在新会话中可直接发送：
> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M1**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键避坑清单（Pitfalls）
1. **`ProtoGenerator` 验证陷阱**：本方案**不改 `ProtoGenerator/index.ts`**（无需重新编译 `index.js`），但 `publish.bat` 中间步骤失败仍可能退出码 `0`，运行后务必人工检查完整终端输出和生成文件 diff（确认无 `requestId` 混入 `MessageCodes.ts` / `MessageContainer.ts`）。另注：被 `.gitignore` 忽略的 `protoDist/CommonProto.json` 可能保留历史运行的旧产物，直到被 `publish.bat` 覆盖。
2. **禁止原地修改共享缓存 `NetPacket.bytes`**：`NetPacket.withRequestId(requestId)` 在 `requestId > 0` 时必须拷贝新数组再写前 4 字节小端头，否则会污染 13 个 Grain 的共享缓存包并引发并发竞态。
3. **禁止查询型 Gateway 在状态提交前派发旧 `Msg*` 通知**：`ReadResource` 查询型纯净 `Gateway` 方法只负责请求并返回 `data`；旧通知若仍有监听方，须在 `ReadResource` 的 `onCommitted` 钩子（或 `@deprecated reqXxx` 包装提交状态之后）派发，否则监听方会读到旧快照。
4. **禁止用 `sData.toJson()` 读取 `errorCode`**：每次收包 `toJson()` 会递归深拷贝整棵大地图/战局对象树；收包通道统一走 $O(1)$ `getErrorCode()`，`WebsocketConnection` 日志打印 `msgData?.toJson()` 前必须先判 `Logger.checkIsLogEnabled()`。
5. **`CommonProto.proto` edition `2024`**：严禁整文件读取；`reserved` 只允许数字（禁止引号字段名）。
6. **禁止手改生成文件**：`src/proto/schema/`、`src/networks/MessageCodes.ts`、`src/utils/ServerErrorCode.ts`、`src/utils/ClientErrorCode.ts`、`Twgs.Common/src/proto/accessors/`、`Twgs.Common/src/Helpers/ServerErrorCode.cs`、`CommonProto.dll`。
7. **双 Barrel 与导出顺序**：`src/internal.ts` 导出顺序严格敏感（eager 依赖须在消费方之前），重命名 `*Proxy -> *Gateway` 时必须原地替换；核心/棋盘模块仅 import `src/internal.ts`（含 `import type`），旧 UI 面板仅 import `src/internalLegacy.ts`；每次重命名必跑 `tests/internal-modules.test.mjs`。
8. **Windows PowerShell 5.1 语法**：不支持 `&&` / `||`（用 `;` 并检查 `$LASTEXITCODE` / `$?`）；`Select-String` 不支持 `**` 递归（请先 `Get-ChildItem -Recurse`）；临时验证工程放在所有仓库目录之外并在用后清理。
9. **Git 卫生**：施工前先查三仓 `git status -s`，保留无关修改；不编辑根 `README.md`，未经明确要求不执行 stage/commit。
