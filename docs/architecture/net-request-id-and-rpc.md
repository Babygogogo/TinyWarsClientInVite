# TinyWars `MessageContainer.requestId` 与前端 `Networks_Manager.request()` 全链路改造规格与里程碑蓝图

> **文档用途**：本文档为 TinyWars 跨三仓实施 **`MessageContainer.requestId` + 后端全量显式 `ReplyTarget` 透传 + 前端 `Networks_Manager.request()` / Push 双通道 + `CachedDataAccessor` Promise 化 + `*Proxy.ts -> *Gateway.ts` 统一重命名** 的唯一权威技术规格与多里程碑执行蓝图。后续任意新会话只需结合根目录 `AGENTS.md` 及 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）阅读本文档，即可按里程碑 **M1–M9** 独立施工与验收，避免单次变更面积过大。
>
> **远期背景**：仓库计划接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览渲染。施工期间不并行开发其他功能、不中途上线，完工后前后端与协议统一上线，因此以架构纯净为最高准则，同时确保每个里程碑都可独立编译、测试与运行。
>
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：
> - `TinyWarsExternals`：Protobuf 协议源（`CommonProto.proto`）、错误码源与生成器
> - `TinyWarsGameServerCs`：.NET 10 + Microsoft Orleans 9.1.2 单进程 co-hosted Silo 服务端
> - `TinyWarsClientInVite`：Vite 8 + TypeScript 6 ESM 客户端

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

以下决策已在 3 轮 `/grill-me` 需求对齐中全部拍板，后续任意里程碑施工均必须严格遵守，不得私自折中或偏离：

1. **Proto 契约**：
   - `NetMessage.MessageContainer` 新增 `uint32 requestId = 8 [default = 0];`（位于 1–15 字段号区间，wire tag `0x40` 仅占 1 字节；服务端主动推送 `requestId = 0` 时线上 **0 字节开销**）。
   - `requestId = 0` 专留服务端主动推送；客户端上行从 `1` 开始自增，`uint32` 回绕 `0xFFFFFFFF -> 1`，严格跳过 `0`。
   - 顺手消除全仓唯一“ACK + 异步推 N 单包”的查询特例：`MsgUserGetPublicInfoArray.S` 新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`，直接随响应返回数组。
2. **后端全量显式透传（不使用隐式 `RequestContext`）**：
   - 定义 `[GenerateSerializer] readonly record struct ReplyTarget(string ConnectionId, uint RequestId)`（位于 `Twgs.Common/src/Net/ReplyTarget.cs`），显式替代全仓 **280** 个 `Nmh` handler、**226** 个带 `connectionId` 的 `IGrain*` 接口方法（含 `exe*` 及 **8** 个非 `exe` 命名的 Grain 方法：`sendAllEnabledBriefDataVersions`、`sendAllInfoVersions`、3 个 `createRoom`、3 个 `create*AndBroadcast`；`INetManager` 已注释不计，`IGrainUser.kickConnections` 保持 `ConnectionIdType?`）与 **822** 处发送调用中的 `connectionId` 参数。
   - 业务代码完全显式可追踪，编译器强制校验 `ConnectionId` 与 `RequestId` 成对传递。
3. **后端缓存零反序列化复用 + 显式群发/广播重载**：
   - 保留 **13** 个 Grain 中全部 **20** 处预编码缓存 `NetPacket` 字段/字典（`_encodedMsg*`），通过 `NetPacket.withRequestId(uint requestId)` 在 Protobuf wire 字节末尾追加 2–6 字节 `requestId` varint；`requestId == 0` 时零拷贝直接返回原包。
   - `INetService` 提供显式带 `ReplyTarget?` 的发送/群发/广播重载：**仅命中 `replyTarget.ConnectionId` 的那一条连接附加 `requestId`**，其余玩家及同账号其他标签页均发 `requestId = 0` 的原始 `NetPacket`。
4. **后端入口三道守卫**：
   - **限流提取**：触发全局限流 `getLimiterForAll()` 时，轻量扫描原始帧内 top-level field 8（wire type 0）提取 `requestId`（不做完整 `ParseFrom`），回传带该 `requestId` 的 `MsgCommonError(Common_RequestTooFrequent_0001)`。
   - **强校验上行 `requestId > 0`**：在最终收口里程碑 **M9** 开启强制校验，收到 `requestId == 0` 的客户端上行帧直接回 `MsgCommonError(NetService_OnWebSocketReceived_0000)` 拒收。
   - **异常与漏回包兜底**：`try/catch/finally` 包装 `await NmhPublics.handle(...)` 并启用轻量运行时 `_pendingReplies` 漏回包检查（收到 `requestId > 0` 登记，实际发出含该 `requestId` 帧时销账）；`catch` 与 `finally` 均须先确认连接仍存活（`getConnection(connectionId) is not null`），避免连接在请求处理中途断开时产生误报或竞态日志；未捕获异常回 `MsgCommonError(NetService_OnWebSocketReceived_0001, requestId)`，正常结束但未断线且未回包时打 `Error` 日志并兜底回 `MsgCommonError(NetService_OnWebSocketReceived_0002, requestId)`。
5. **前端 `Networks_Manager.request()` 强类型 Reject 契约**：
   - 提供强类型 `RequestMapping` / `ResponseMapping`，编译期禁止对 10 个无 `C` 的纯推送消息调用 `request()`。
   - 成功 `resolve(sData)`；所有失败（`"server_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`）统一 `reject(NetworkRequestError)`（附带 `kind`、`msgName`、`requestId`、`errorCode?`、`response?` 原始 `S`）。
   - 默认超时 `15_000 ms`（支持 `timeoutMs` 覆写，心跳用 `8_000 ms`，大包/存档可按需放宽到 `30_000–60_000 ms`），支持 `AbortSignal`，断线/销毁连接立即 fail-fast reject 全部在途请求。
   - 最终收口（**M9**）彻底删除公开 `Networks_Manager.send()`。
6. **前端 Toast 策略**：
   - `server_error` 默认自动调用 `_feedbackHandler.onServerError(errorCode)`（沿用 `MsgMpwCommonHandleBoot` 与 `Common_RequestTooFrequent_0001` 豁免）。
   - `not_connected` 默认调用 `_feedbackHandler.onSendWhileDisconnected()`（A0014）。
   - `timeout` / `aborted` / `disconnected` 不弹 Toast。
   - 支持调用方传 `suppressErrorToast: true` 关闭；全部 **78** 处网络 `ReadResource` 的后台拉取默认传 `suppressErrorToast: true`（现有 86 处 `CachedDataAccessor` 中的其余 8 处为：1 处走 HTTP `fetchBinary` 的 `GameConfig`，以及 7 处因旧 fire-and-forget 批量请求遗留的空 Barrier，将在对应里程碑直接拆除）。
7. **前端 RPC / Push 正交双通道**：
   - 收到 `requestId !== 0` 时仅查找并结算 `_pendingRequests`（绝不重复转发 Push 监听器；超时/取消后的迟到包直接丢弃）。
   - 收到 `requestId === 0` 时走 Push 通道（`addListeners`），且与 `request()` 复用同一纯状态更新函数 `applyMsgXxx(data)`，杜绝双倍应用与漏同步。
8. **前端读模型彻底升级**：
   - 现有 **86** 处 `CachedDataAccessor` 实为 **78 处网络 `ReadResource` + 1 处 HTTP `GameConfig` + 7 处空 `reqData` 的 Barrier 同步器**：
     - **79** 处 `ReadResource`（78 网络 + 1 HTTP）全部升级为 Promise 拉取模式 `fetchData: (key, signal?) => Promise<Undefinable<DataType>>`（保留 `setData` 供 Push 热更新与本地水合），删除全部 `updateOnFailedMsgXxx` 胶水；
     - **7** 处空 Barrier 在对应里程碑（M2/M6/M7/M8）直接拆除（改由父流程直接 `await` 批量 `Gateway` Promise），并在 **M9** 同步拆除 `ReadResourceController.updateOnRequestFailed`、`DomainReadModelRegistry.registerBarrierAccessor` 与 `CachedDataAccessor.getData()` 中旧的 `> 10s` 重发补丁；
     - 严格遵守**单一写入归属**：`ReadResource` 的 `fetchData` 返回数据后由 `CachedDataAccessor` + `ReadResource` 提交钩子统一完成一次 `normalizeData` 与 `LayeredReadResource.writeLocal`（IndexedDB 持久化），避免 `Gateway`、`CachedDataAccessor` 与 `ReadResource` 双重写、双倍通知或绕过归一化/落盘。
   - 重试策略改为**仅对瞬态错误重试**（`timeout`、限流 `Common_RequestTooFrequent_0000` / `Common_RequestTooFrequent_0001`）；确定性业务错误、`not_connected`、`disconnected`、`aborted` 立即失败不重试。
9. **Gateway 命名统一与旧 Egret 面板最小过渡**：
   - 全仓 **17** 个 `*Proxy.ts` 同步重命名为 `*Gateway.ts`（完成后全仓共有 **28** 个 `*Gateway.ts`：**27** 个网络 Gateway + **1** 个本地单人 `src/singlePlayerWars/LocalGateway.ts`），保持 `src/internal.ts` 原导出行位置不变（依赖顺序敏感）并更新全仓引用。
   - 全部 **27** 个网络 Gateway 导出纯净新 `async` 方法（去掉历史 `req` 前缀，返回 rejecting Promise，供 Model、`AppCore` 与未来 React 调用）；旧 `reqXxx(...)` 保留为 2 行 `@deprecated` 薄包装（内部 `void xxx(...).catch(() => {})`）专供旧 Egret 面板过渡，杜绝误触发 `AppCore` 的 `window.unhandledrejection`。
   - 保留旧 Egret 面板真订阅的 `Msg*` 通知与 **5** 个旧面板仍在监听的 `Msg*Failed`（外加 1 个纯推送 `MsgRlwLevelClearValidatedFailed`），删除其余 **15** 个无人监听或被 `try/catch` 替代的死 `Msg*Failed`（同步清理 `src/notifications/Mapping.ts`）。
10. **每里程碑可编译、可测、可运行原则**：
    - M1–M8 期间保留少量明确的过渡开关（`NmhPublics` 临时薄适配、`NetService.StrictRequireRequestId = false`、`Networks_Manager.send` `@deprecated`、`CachedDataAccessor.reqData` 过渡分支），保证每个里程碑完工后全仓可编译、可测试、可运行；在 **M9** 一次性拆除全部过渡代码。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrModel["React / Model / AppCore\n(async/await + try/catch)"]
        LegacyPanel["Legacy Egret Panels\n(minimal transition)"]
        ReadRes["ReadResource /\nCachedDataAccessor (79;\n7 barriers removed)"]
        GW["27 Network *Gateway.ts\n(async xxx + @deprecated reqXxx)"]
        NM["Networks_Manager\n(requestId > 0 RPC Map\n& requestId == 0 Push)"]
        ReactOrModel --> GW
        ReadRes --> GW
        LegacyPanel -->|"reqXxx() thin wrapper"| GW
        GW -->|"request(msgName, c, opts)"| NM
        NM -->|"onPush (requestId == 0)"| GW
        GW -->|"shared applyMsgXxx()"| ReadRes
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9)"]
        direction TB
        WS["NetService.OnWebSocketReceived\n(1. limiter tag-8 scan\n2. ParseFrom + requestId check\n3. _pendingReplies guard)"]
        NMH["NmhPublics & 280 Nmh*.cs\n(explicit ReplyTarget)"]
        Grains["37 Active Grain Interfaces &\nCommon Executors\n(explicit ReplyTarget / ?)"]
        Send["INetService.send / broadcast\n(NetPacket.withRequestId\nfor ReplyTarget.ConnectionId only)"]
        Cache[("13 Grains / 20 Cached\nNetPacket (_encodedMsg*,\nrequestId = 0)")]
        WS --> NMH --> Grains --> Send
        Cache --> Send
    end

    NM <-->|"WebSocket binary MessageContainer\n(requestId = 8 [default=0])"| WS
    Send -->|"ReplyTarget conn: wire tail +0x40 varint\nOther conns / broadcast: raw packet (0)"| NM
```

---

## 3. Proto 与代码生成器详细规范（`TinyWarsExternals`）

### 3.1 `CommonProto.proto` 改动
文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁止整文件读取**，仅编辑目标行段；若涉及 `reserved`，仅允许数字声明）。

1. **`NetMessage.MessageContainer`（约 L4009）**：在空闲号段 `8..19` 新增：
   ```protobuf
   uint32 requestId = 8 [default = 0];
   ```
   - `uint32` 避开 JS `64-bit` 整数经 `Number(...)` 转换的精度/类型隐忧。
   - 默认值 `0`：纯推送包不编码该字段（0 字节开销）；有值时 tag `(8 << 3) | 0 = 0x40` + 1–5 字节 varint。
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

### 3.2 `ProtoGenerator/index.ts` 改动（必改，否则编译与运行时均会出错）
文件：`../TinyWarsExternals/utils/ProtoGenerator/index.ts`

1. **`generateFilesForNetMessageCodes()`（L8–L27）**：
   - 现状遍历 `MessageContainer.fields` 全部字段，会把 `requestId = 8` 混入 `MessageCodes` 枚举。
   - 改为仅保留消息体字段（例如过滤 `fields[k].type` 不在原始类型集合中，或排除 `k === "requestId"`；建议按 `fields[k].type` 判断非原始类型且字段名为 `Msg*`，同时校验排除 `requestId`）。
2. **`ViteClientSchemaGenerator.generateFieldsClassMethodGetMessageData()`（L673–L703）**：
   - 现状将 `MessageContainer` 全部 `sortedFields` 按 ID 升序拼为 `return this._f1 ?? this._f2 ?? ...`。
   - 因字段号 `8` 排在绝大多数 `Msg*` 字段（`20..584`）之前，**不排除会导致**：
     1. 返回类型联合混入 `number`，直接打爆 `Manager.ts` 的 `ResponseMapping`；
     2. 运行时 `getMessageData()` 直接返回 `requestId` 数字而不是消息体！
   - 必须将 `getMessageData()` 的候选字段过滤为非原始类型消息字段（排除 `requestId`）。
3. **验证 `ServerSchemaGenerator`**：
   - 确认 `Twgs.Common/src/proto/accessors/nsCommonProto/nsNetMessage/MessageContainerAccessor.cs`（文件内 C# `namespace` 为 `NsCommonProto.NsNetMessage`）正常生成 `checkHasRequestId()` / `getRequestId()` / `setRequestId(uint?)`，且不破坏原有 `Msg*` accessor。
4. **重新编译与发布顺序**：
   - `publish.bat` **不会**自动编译 `index.ts`！修改后必须先在 `../TinyWarsExternals/utils/ProtoGenerator/` 执行 `tsc`（或确认 `index.js` 已更新），再执行 `& $env:ComSpec /c publish.bat`。
   - `publish.bat` 中间步骤失败仍可能退出码 `0`，必须人工核对完整日志与生成文件 diff（`MessageCodes.ts`、`src/proto/schema/`、`Twgs.Common/src/proto/accessors/`、`CommonProto.dll`）。另注：被 `.gitignore` 忽略的 `protoDist/CommonProto.json` 可能残留历史实验输出，跑 `publish.bat` 时会被覆盖，施工前核对时勿被误导。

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

### 4.2 `NetPacket.withRequestId` 与轻量帧扫描工具
修改 `Twgs.Common/src/Net/NetPacket.cs` 与 `Twgs.Common/src/proto/Utils.cs`：
1. **`NetPacket.withRequestId(uint requestId)`**：
   - 若 `requestId == 0`，零拷贝直接返回 `this`。
   - 否则计算 `uint32` 的 LEB128 varint 长度 `varintLen`（1–5 字节），分配 `new byte[this.bytes.Length + 1 + varintLen]`，`Buffer.BlockCopy` 拷贝原字节，在末尾写入 tag byte `0x40`（`(8 << 3) | 0`）和 varint 编码的 `requestId`。
   - **前提守卫**：所有经 `MessageContainer` 构造的包都必须保证未显式设置 `RequestId`——将断言/抛错 `msg.HasRequestId` 放在 **`NetPacket(MessageContainer msg)` 构造函数内**（从而同时覆盖 `Utils.createNetPacket(msg)` 与直接 `new NetPacket(msg)`），因为 Protobuf Edition `2024` 具有显式 presence，即使赋值 `msg.RequestId = 0` 也会使 `HasRequestId == true` 并编入多余的 2 字节 `0x40 0x00`，同时防止同一帧被重复追加两个 `requestId`。
2. **`NetPacket.TryReadRequestIdFromRawFrame(ReadOnlySpan<byte> payload, out uint requestId)`**（供全局限流使用）：
   - 仅遍历顶层 Protobuf tag，跳过 wire type `0`（varint）、`1`（64-bit 8 字节）、`2`（length-delimited `len + skip`）、`5`（32-bit 4 字节）；遇到异常 wire type 或越界立刻返回 `false`（不抛异常）；
   - 遇到 field number `8` 且 wire type `0` 时解析 `uint32` varint 并记录（Protobuf 规范允许重复标量字段以最后一次为准，也可在首次完整读取后继续扫描至末尾或直接返回最后一个有效值）。

### 4.3 `INetService` 显式重载与精确打标规则
修改 `Twgs.Common/src/Net/INetService.cs` 与 `Twgs.MainServer/src/Net/NetService.cs`：
- 新增/调整接口方法：
  ```csharp
  // 单连接回复（requestId > 0 时追加并销账 _pendingReplies；requestId == 0 时发原包）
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
  - 安全不变量：`send(int userId, msg, replyTarget)` **永远不会**向不属于该 `userId` 的连接发送数据；仅当 `connId == replyTarget.ConnectionId` 确实属于该 `userId` 时才附加 `replyTarget.RequestId` 并销账 `_pendingReplies`（循环调用方也建议显式传 `userId == requesterUserId ? replyTarget : null`）。`send(userIds, msg, replyTarget)` 与 `broadcast(msg, usersOnly, replyTarget)` 同理仅对命中的 `replyTarget.ConnectionId` 打标，同时防止同一次 `send` 里同一 `connectionId` 重复被发两次时重复打标。
  - 若因真实逻辑缺陷或竞态导致发起者连接未收到带 `requestId` 的包，由 `_pendingReplies` 守卫（且确认连接仍存活）负责暴露并兜底回 `0002`。
- **过渡期重载二义性提示（M1–M8）**：当 `send(ConnectionIdType?, int, NetPacket)` 与 `send(ReplyTarget?, int, NetPacket)` 共存期间，严禁在调用处传无类型字面量 `null`（会触发 C# `CS0121` 重载二义性），应显式强转（如 `(ReplyTarget?)null`）或直接迁移对应调用点。
- **单次打标与销账**：在 `NetService` 内部实现统一底层辅助方法 `_sendToConnection(ConnectionIdType connectionId, NetPacket msg, uint requestId)`：
  - 若 `requestId > 0`，调用 `_pendingReplies.TryRemove((connectionId, requestId), out _)`；
  - 传入 `msg.withRequestId(requestId)` 给 `connection.send(...)`。
  - 注意：`send(userId, ...)` 场景下如该 `userId` 在执行完登出或刚被顶号时已不在线，`send` 对该已关闭连接不会发包；`OnWebSocketClosed` 负责清理该 `connectionId` 在 `_pendingReplies` 中残留的所有 key。

### 4.4 `NetService.OnWebSocketReceived` 入口守卫流程
> **插件 DI 结构注意**：在 `Twgs.MainServer/src/Net/NetService.cs` 中，`OnWebSocketReceived` 与 `OnWebSocketClosed` 位于私有嵌套类 `WebSocketReceivedPlugin` / `WebSocketClosedPlugin` 内，目前 TouchSocket 容器仅注册了 `INetService`。施工时需在 `setupWebSocketService()` 中同时注册 `NetService` 单例（或在 `NetService` 上暴露内部辅助方法供插件调用），以在接收插件、`NetService.send(...)` 与断线插件之间安全共享 `_pendingReplies`。

1. 仅处理 `WSDataType.Binary` 且 `e.DataFrame.FIN` 的帧，更新 `connection.setLastActivityTimestamp(...)`。
2. **全局限流**：若 `!connection.checkAndUpdateLimiter(NetRequestLimiter.getLimiterForAll())`：
   - 调用 `NetPacket.TryReadRequestIdFromRawFrame(e.DataFrame.PayloadData.Span, out var rateLimitedRequestId)`；
   - 构造 `MsgCommonError(Common_RequestTooFrequent_0001)`，若 `rateLimitedRequestId > 0` 用 `withRequestId(rateLimitedRequestId)` 发送，否则发原包；直接 `return`。
3. `MessageContainer.Parser.ParseFrom(e.DataFrame.PayloadData.Span)` 解码失败直接 `return`。
4. **上行 `requestId` 校验**：
   - `var requestId = container.HasRequestId ? container.RequestId : 0u;`
   - 若 `StrictRequireRequestId && requestId == 0`：发送 `MsgCommonError(NetService_OnWebSocketReceived_0000)` 并 `return`（**M1–M8 期间 `StrictRequireRequestId = false`，M9 切换为 `true`**）。
5. **登记在途并异步托管执行**：
   - 构造 `var replyTarget = new ReplyTarget(connectionId, requestId);`。
   - 若 `requestId > 0`，登记 `_pendingReplies.TryAdd((connectionId, requestId), 0);`（若同一连接重复并发同 `requestId`，记录 Warning）。
   - 调用独立私有方法 `this._netService.handleWithGuardAsync(connectionId, requestId, container)`（不阻塞接收循环）：
     ```csharp
     try {
         await NmhPublics.handle(this._netService, this._netService.getOrleansClusterClient(), replyTarget, container);
     } catch (Exception ex) {
         if ((requestId > 0) && this._pendingReplies.TryRemove((connectionId, requestId), out _)) {
             if (this._netService.getConnection(connectionId) is not null) {
                 this._netService.getLogger().LogError(ex, "Unhandled exception while handling request {RequestId} on {ConnectionId}", requestId, connectionId);
                 this._sendErrorToConnection(connectionId, requestId, ServerErrorCode.NetService_OnWebSocketReceived_0001);
             }
         } else {
             this._netService.getLogger().LogError(ex, "Unhandled exception while handling request {RequestId} on {ConnectionId}", requestId, connectionId);
         }
     } finally {
         if ((requestId > 0) && this._pendingReplies.TryRemove((connectionId, requestId), out _)
             && (this._netService.getConnection(connectionId) is not null)
         ) {
             this._netService.getLogger().LogError("Missing reply for request {RequestId} on {ConnectionId} (msgCase: {Msg})", requestId, connectionId, ...);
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
   > 另有 **4 个私有双用途辅助方法**也使用了 3 参数 `send(connectionId, userId, ...)`，须在对应里程碑同步升级为 `ReplyTarget?`：`GrainCampaignManager._exeCmGetDesigningCampaignIdArray`（L85，M7；L38 传 `null`，过渡期须强转 `(ReplyTarget?)null` 防 `CS0121`）、`GrainRlwCampaignManager._exeRmGetDesigningCampaignIdArray`（L90，M8；L41 传 `null`，过渡期须强转 `(ReplyTarget?)null`）、`GrainMpwWar.sendWatchOutgoingInfo`（L1616，M6）与 `GrainMpwWar.sendWatchIncomingInfo`（L1642，M6）。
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
   - M6 改动：`Executor.executeAndRespond` 将 `string? connectionId` 升级为 `ReplyTarget? replyTarget`（真人操作 `exeMpwExecuteWarOperation` 传入 `replyTarget`；`checkAndHandleAutoActionRecursively` 触发的 AI/系统自动操作传 `null`），并将 `int? requesterUserId` 与 `ReplyTarget? replyTarget` 一并通过全部 34 个操作执行器返回的委托签名（`Func<ChangedThingsForWarOperation, int, int?, ReplyTarget?, Dictionary<int, WoContainer>?>`）透传进 `Common.postProcessMpwWarOperation`（同步为 `postProcessMpwWarOperation` 增加 `int? requesterUserId` 与 `ReplyTarget? replyTarget` 参数），在 **L78（复用缓存包）与 L100（新生成包）两处**均传给 `netService.send(userId, encodedMessage, userId == requesterUserId ? replyTarget : null)`。
   - **顺手修复既有双发错包 Bug**：`GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）在 `Executor.executeAndRespond` 已回错返回 `null` 后，又发了第二次 `MsgMpwExecuteWarOperation` 错误包，M6 一并移除重复发送，同时在 `Executor.sendResponseForError` 中补充设置 `responseData.WarId`（取 `war.getWarId()`）以保持错误包字段一致。
5. **`NmhUserGetPublicInfoArray` 直返数组改造**：
   - 移除原有“先回空 ACK 再 fire-and-forget 推 N 个 `MsgUserGetPublicInfo.S`”模式。
   - 在 `IGrainUser` 提供只读方法 `Task<byte[]?> getEncodedUserPublicInfo()`。**注意**：`GrainUser._encodedMsgUserGetPublicInfo`（L1614–1637）缓存的是外层 `MessageContainer`（包裹 `MsgUserGetPublicInfo.S`）的 `NetPacket`，不是裸 `UserPublicInfo` 字节，因此**不能**直接返回 `_encodedMsgUserGetPublicInfo.bytes`；应抽取共用 `_generateUserPublicInfo()` 辅助方法，或单独维护 `byte[]? _encodedUserPublicInfo` 并在现有全部 14 处 `_encodedMsgUserGetPublicInfo = null` 同步置空。在 `NmhUserGetPublicInfoArray` 中并发查出存在的用户 `UserPublicInfo` 后解析/填入 `responseData.UserPublicInfoArray`，一次性通过 `netService.send(replyTarget, response.createNetPacket())` 返回。
6. **后端延迟发包、0~N 回包与必须用 `requestId = 0` 的内部附带推送清单（全量实测核查）**：
   - **`GrainChatMapReview.exeChatAddMessage`（L64–L79，M3 必改）**：地图委员会成员（`requesterUserId != toTarget`）发言时，目前对发起者的发包在未 await 的 `_ = Task.WhenAll(taskList)` 异步任务中，必触发 `Missing reply (0002)`。必须将对发起者的 `send(requesterUserId, encodedResponse, replyTarget)` 提到同步路径，并在异步委员广播循环中排除 `requesterUserId`。
   - **`NmhGmUpdateReplayInfo`（L53–L64，M3 必改）**：目前在 `for` 循环中每命中一条发一次 `MsgGmUpdateReplayInfo.S`（0 条命中触发 `0002`，多条命中后续包被客户端丢弃且易超 15s）。改为校验通过并置 `isGenerating = true` 后**立即回单次 ACK（带 `replyTarget`）**，再在后台任务中执行循环并用 `try/finally` 重置 `isGenerating = false`（或改为单次汇总回包）。
   - **`NmhMeSubmitNormalMap`（L157，M3 过渡适配 + M7 随 `NmhMeSubmitNormalMap` 升级）**：内部 fire-and-forget 调用 `actionForAddChatMessage.handle(...)` 在 **M3**（`NmhChatAddMessage.handle` 改接收 `ReplyTarget` 时）即须改为传 `new ReplyTarget(connectionId, 0)` 以保持编译通过；M7 升级 `NmhMeSubmitNormalMap` 自身时再改为 `new ReplyTarget(replyTarget.ConnectionId, 0)`，严禁透传 `MsgMeSubmitNormalMap` 的 `RequestId`。
   - **全部其余附带推送调用（均必须显式传 `new ReplyTarget(replyTarget.ConnectionId, 0)` 或纯 `connectionId` 推送，严禁透传外层 `RequestId`）**：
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

### 5.1 `Networks_Manager.request()` 与 Push 双通道
修改 `src/networks/Manager.ts`：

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

**执行与结算语义**：
1. `options?.signal?.aborted` 为 `true` → 立即 `reject(NetworkRequestError("aborted", ...))`，不发包、不弹 Toast。
2. 未连接（`!connection || !connection.isConnected`）→ 若 `!options?.suppressErrorToast` 调 `_feedbackHandler?.onSendWhileDisconnected?.()`；立即 `reject(NetworkRequestError("not_connected", ...))`。
3. 分配 `requestId`：`uint32` 自增，回绕 `0xFFFFFFFF -> 1`（绝不为 `0`）。
4. 显式编码 `MessageContainer.fromJson({ [msgName]: { c: payload }, requestId } as MessageContainerJson).encode()`（日志打印直接用入参 `msgName`，彻底消灭靠 `for..in` 猜第一个 key 的脆弱 `getMessageName`）。
5. 登记 `_pendingRequests.set(requestId, entry)` 并挂载超时定时器（默认 `15_000 ms`）与 `signal.addEventListener("abort", ..., { once: true })`（触发时清理并 `reject("aborted")`）。
6. `_onConnectionClosed` / `_onConnectionErrored` / `destroyConnection` → 清空 `_pendingRequests` 并全部 fail-fast `reject("disconnected")`（不重复弹 Toast，重连状态与提示仍走既有路径）。
7. **收包路由 `dispatchWithContainer(container)`**：
   - `const requestId = container.getRequestId() ?? 0;`
   - **当 `requestId !== 0`（RPC 回包通道）**：
     - 取出并删除 `_pendingRequests.get(requestId)`；若未命中（超时/已取消/迟到包）**直接丢弃并返回**（绝不落入 Push 监听器）。
     - 清理超时定时器与 `abort` 监听。
     - 若 `msgData instanceof MsgCommonError`：提取 `errorCode`；非 `suppressErrorToast` 且 `errorCode` 存在且不为 `Common_RequestTooFrequent_0001` 时调 `onServerError(errorCode)`；`reject(NetworkRequestError("server_error", { errorCode, response: sData, ... }))`。
     - **响应消息名守卫**：若 `msgName !== entry.msgName`（防止后端某处误将附带推送包带上外层 `requestId` 后被当作 `ResponseMapping[K]` resolve），打 `Logger.error(...)` 并 `reject(NetworkRequestError("server_error", { msgName: entry.msgName, requestId, response: sData }))`。
     - 若 `sData == null`：`reject(NetworkRequestError("server_error", { response: null, ... }))`。
     - 提取 `errorCode = (sData.toJson() as { errorCode?: number })?.errorCode`：
       - 若非 0：非 `suppressErrorToast` 且非 `MsgMpwCommonHandleBoot` 且不为 `Common_RequestTooFrequent_0001` 时调 `onServerError(errorCode)`；`reject(NetworkRequestError("server_error", { errorCode, response: sData, ... }))`。
       - 否则：`resolve(sData)`。
     - **直接 `return`，绝不转发给 `addListeners`（Push 监听器）**。
   - **当 `requestId === 0`（Push 通道）**：
     - 维持既有 `addListeners` 分发逻辑（保留对主动推送错误如 `MsgCommonError` / `MsgRlwLevelClearValidated` 的 `onServerError` 提示检查）。
8. **过渡与清理**：M1–M8 期间保留 `@deprecated export function send(...)`（内部按显式消息名或跳过 `requestId` key 打印日志），**M9 全量迁完后彻底删除公开 `send()`**。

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

### 5.3 `CachedDataAccessor` 与 `ReadResource` 升级规范
修改 `src/auxiliaryTypes/CachedDataAccessor.ts` 与 `src/auxiliaryTypes/ReadResource.ts`：
1. 主配置项新增 `fetchData: (key: KeyType, signal?: AbortSignal) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>`（并支持可选 `shouldRetry?: (error: unknown) => boolean`）。
2. `CachedDataAccessor` 内部为每个在途 key 维护一个 `AbortController`；在 `abortPending(key)` 或外部 `setData(key)`（如 Push 热更新到达）时自动 abort 对应控制器。**同时移除 `getData()` 内现有的 `> 10s` 陈旧请求重发补丁**（与 15s RPC 超时冲突）。
3. **单一写入归属（解决 `Gateway` × `CachedDataAccessor` × `ReadResource` 三层写入冲突）**：
   - 在现有 `ReadResource.ts` 中，`normalizeData` 与 `LayeredReadResource.writeLocal`（IndexedDB 持久化）挂在 `ReadResourceController.setData / setDataAndPersist` 上而非 `CachedDataAccessor.setData` 上。
   - **79 处 `ReadResource`（78 网络 + 1 HTTP `GameConfig`）统一规则**：
     - `fetchData(key, signal)` 调用纯净 `Gateway` 查询方法（网络资源透传 `{ signal, suppressErrorToast: true }`；`GameConfig` 走 `Helpers_AssetLoader.fetchBinary`）并**直接返回领域数据**（`Gateway` 方法本身不调用 `controller.setData`）；
     - `CachedDataAccessor` 提供可选提交钩子（例如 `setCommitHooks({ normalizeData, onCommitted })` 或由 `ReadResource` 接管落盘），在 `fetchData` resolve 且未被 abort/取代时，**仅执行一次** `normalizeData` 与 `LayeredReadResource.writeLocal`，绝不双倍 `setData` / 双倍 `revision++` / 自 abort；注意 `LayeredReadResource` 内部维护 `KeyType -> CacheKey` 映射 `_keyByCacheKey`（并在 `clearMemory()` 清空），因此提交钩子在调用 `writeLocal(origKey, normalized)` 前须校验 `_clearEpoch` 未推进且 `_keyByCacheKey.get(cacheKey)` 存在；同时 `CachedDataAccessor.fetchData` 路径必须做代际/ABA 保护，避免不接受 `AbortSignal` 的 HTTP 请求（如 `GameConfigResource` 的 `Helpers_AssetLoader.fetchBinary`，见 `tests/domain-read-models-m3.test.mjs` ABA 回归用例）在 `abortPending` 后迟到 resolve/reject 污染后续请求；
     - 外部 `setData(key, data)`（来自 `requestId === 0` Push 或本地水合）仍负责 abort 在途控制器并经 `ReadResourceController.setData` 更新。
   - **非 `ReadResource` 写入/变更/Store 类 RPC**（如登录、改资料、聊天、邮件、广播、房间操作、战局操作）：`Gateway` 在 `request()` resolve 与 Push（`requestId === 0`）回调中复用同一纯函数 `applyMsgXxx(data)`。
4. **7 处空 `reqData` Barrier 的拆除计划**（这些 Barrier 仅因旧批量 `send()` 无 Promise 而存在）：
   - **M2（1 处）**：`NormalMapModel._briefDataArrayAccessor`（直接 `await` `getBriefDataArray`）；
   - **M6（1 处）**：`RwModel._replayInfoArrayAccessor`（直接 `await` `getReplayInfoArray`）；
   - **M7（3 处）**：`SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；
   - **M8（2 处）**：`RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。
5. **默认瞬态重试判定** `defaultShouldRetry(error)`：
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
   ```
   - `timeout` / 限流错误最多重试 `maxRetryCount`（默认 `5` 次，间隔 `retryDelayMs = 1000 ms`）。
   - 其他确定性业务错误、`not_connected`、`disconnected`、`aborted` 立即进入终态 `status: "error"`（`aborted` 按既有语义走 `idle`/`ready`）且 resolve `null`，绝不再连发 6 次请求。
6. **过渡与测试影响**：
   - M1–M8 期间保留旧 `reqData` + `updateOnRequestFailed` 过渡分支以保障未迁移 Model 编译通过；**M9** 删除 `CachedDataAccessor` 旧分支、`ReadResourceController.updateOnRequestFailed` 与 `DomainReadModelRegistry.registerBarrierAccessor`。
   - **生命周期与 ReadModel 测试同步演进**：`tests/domain-read-models-lifecycle.test.mjs` 目前强断言 `79 ReadResources + 7 BARRIER_MANIFEST + 4 list stores = 90`、`publicCount === 62`、`userCount === 28` 及 `totalAccessors === 86`，且在 `autoConnectNetwork: false`（无连接）下调用 `load(key, true)` 断言 `isFetching === true`，并在 L866–L889 有独立的 `Campaigns` / `RogueLike` Barrier 断线 abort 用例。迁到 `request()` 后无连接会立即 reject `"not_connected"`，因此 **M2** 须为该测试注入已连接的 mock WebSocket（使请求保持在途直至触发 `NetworkDisconnected`），并逐里程碑递减 `BARRIER_MANIFEST`（7 → M2: 6 → M6: 5 → M7: 2 → M8/M9: 0；`entries.length` 90 → 89 → 88 → 85 → 83；`publicCount` 62 → 61 → 60 → 59 → 58；`userCount` 28 → 28 → 28 → 26 → 25；`CachedDataAccessor` 86 → 79），同时同步改写该文件 `MsgUserLogout` 用例中直接调用的旧 Barrier 双步注水（`NormalMapModel` 在 M2、`RwModel` 在 M6、`SpmModel`/`MeModel` 在 M7）并随 M7/M8 拆除 L866–L889 的对应 Barrier 断线用例。以下直接调用 `updateOnFailedMsg*` 或 mock Proxy 的单测也须在对应里程碑同步改写：`tests/auth-user-store.test.mjs`（M2）、`tests/broadcast-changelog-store.test.mjs`（M3）、`tests/domain-read-models-m3.test.mjs`（M2/M6）、`tests/domain-read-models-m4.test.mjs`（M4/M5）、`tests/domain-read-models-m5.test.mjs`（M3/M7）。

### 5.4 Gateway 方法分层与过渡模板
Gateway 方法按是否服务 `ReadResource` 分为两类：
- **变更 / Store 类 RPC**（如 `login`、`setNickname`、`addMessage`）：`request()` 返回后调用共享 `applyMsgXxx(data)`，按需派发旧 `Msg*` 通知并返回 `data`；
- **`ReadResource` 查询类 RPC**（如 `getBriefData`、`getUserPublicInfo`）：`request()` 返回后仅按需派发旧 `Msg*` 通知并直接返回 `data`（状态写入 + `normalizeData` + `writeLocal` 由 `CachedDataAccessor` / `ReadResource` 唯一执行一次），Push 监听回调与 `@deprecated reqXxx` 薄包装仍调用 `applyMsgXxx`。

```ts
// 1. 纯净新 async API（变更 / Store 类示例；供 Model / AppCore / 未来 React 调用，失败直接 reject NetworkRequestError）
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

// 2. 2 行过渡薄包装（专供旧 Egret 面板；杜绝触发 window.unhandledrejection）
/** @deprecated Legacy Egret panel wrapper; remove after React migration. */
export function reqLogin(account: string, rawPassword: string, isAutoRelogin: boolean): void {
    void login(account, rawPassword, isAutoRelogin).catch(() => {});
}

// 3. 仅针对下方 5 个仍被旧 Egret 面板监听的 Msg*Failed，在薄包装的 .catch 内精确派发：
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
| **删除** | `MsgMcrGetRoomStaticInfoFailed` | M4 | 改由 `CachedDataAccessor` Promise reject |
| **删除** | `MsgMcrGetRoomPlayerInfoFailed` | M4 | 改由 `CachedDataAccessor` Promise reject |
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

| 里程碑 | 主题 | 后端 `Nmh` | 前端 `send` | 前端 `CDA`（79 升级 + 删 7 Barrier） | 重命名 `Proxy→Gateway` | 状态 |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **M1** | Proto + 生成器 + 错误码 + 前后端核心底座 | 0 | 0 | 0 | 0 | `[ ]` |
| **M2 ⭐** | 样板域闭环：`Users` + `NormalMap`/`MapManagement` + `Misc`（**评审停靠点**） | 53 | 54 | 12 + 删 1 Barrier | 4 | `[ ]` |
| **M3** | 基础业务域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GameMaster` | 28 | 27 | 5 | 3 | `[ ]` |
| **M4** | 自定义/自由/协作房间域：`Mcr` + `Mfr` + `Ccr` | 45 | 45 | 12 | 3 | `[ ]` |
| **M5** | 排位/匹配/锦标赛域：`Mrr` + `Mmr` + `AutoTourney` + `AutoTourneyRoom` | 42 | 42 | 13 | 2 | `[ ]` |
| **M6** | 多人战局/观战/录像域：`Mpw` + `Ww` + `Replay` | 30 | 30 | 15 + 删 1 Barrier | 3 | `[ ]` |
| **M7** | 单人/地图编辑/战役域：`Spm` + `Me` + `Campaign` + `CampaignManagement` | 44 | 44 | 14 + 删 3 Barrier | 2 | `[ ]` |
| **M8** | RogueLike 域：`RogueLike` + `RlwManagement` | 38 | 38 | 8 + 删 2 Barrier | 0 | `[ ]` |
| **M9** | 最终收口：拆过渡开关、删 `send()`/`reqData`/Barrier API、强校验 `requestId > 0`、全量验收 | 0 | 0 | 0 | 0 | `[ ]` |
| **合计** | **全仓覆盖核对** | **280** | **280** | **79 + 删 7 Barrier = 原 86** | **17** | — |

> 说明：后端 `gameMaster/`（10）的全部 10 个 handler 均已接入 `NmhPublics.cs`，其中后端多出 2 个前端未调用的 handler（`NmhGmGenerateReplayStatistics`、`NmhGmSetUserPassword`）；前端 `GmProxy.ts`（9）则多出 1 个后端无 handler 的孤儿请求 `MsgGmDeleteSpmAllScoreAndReplay`（`src/users/views/UserGameManagementPanel.ts` L74 的 `_btnDeleteAllSpmRank` 仍在调用 `Gm_Model_GmProxy.reqGmDeleteSpmAllScoreAndReplay()`，M3 从该面板 `_updateGroupButtons()` / `_setUiListenerArray()` 移除该无效按钮展示与点击回调——无需修改 `.exml`——后一并清理该孤儿请求），因此 `10 - 2 + 1 = 9`。前端 `Users`（28）多出的 1 个因 `reqLogin` 与 `reqRawLogin` 共用 `MsgUserLogin`；后端 `misc`（5）对应前端 `gameConfigs`（1）+ `Timer`（1）+ `Common`（3）；后端 `multiPlayerWar`（23）对应前端 `Mpw`（13）+ `Ww`（10）；后端 `normalMap`（6）+ `mapManagement`（15）对应前端 `NormalMap`（21）。

---

### 6.2 逐里程碑施工卡片

#### M1 · Proto + 生成器 + 错误码 + 前后端核心底座
- **目标与边界**：完成协议字段、生成器适配、错误码以及前后端通用底座；不迁移任何具体业务域（全部旧业务接口仍通过过渡适配正常运行）。
- **三仓改动清单**：
  - `TinyWarsExternals`：
    - `utils/ProtoGenerator/protoSrc/CommonProto.proto`：`MessageContainer.requestId = 8 [default = 0]`、`MsgUserGetPublicInfoArray.S.userPublicInfoArray = 3`。
    - `utils/ProtoGenerator/index.ts`：过滤 `requestId` 出 `MessageCodes` 与 `getMessageData()`；先 `tsc` 再 `publish.bat`。
    - `utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts`：末尾追加 `NetService_OnWebSocketReceived_0000/0001/0002` 并 `publish.bat`。
  - `TinyWarsGameServerCs`：
    - 新增 `Twgs.Common/src/Net/ReplyTarget.cs`。
    - 修改 `Twgs.Common/src/Net/NetPacket.cs`（`withRequestId`、`TryReadRequestIdFromRawFrame`，以及在 `NetPacket(MessageContainer msg)` 构造函数内校验 `msg.HasRequestId`）。
    - 扩展 `Twgs.Common/src/Net/INetService.cs` 与 `Twgs.MainServer/src/Net/NetService.cs`（`ReplyTarget` 重载且严禁跨 `userId` 补发、保留纯推送单连接 `send(in ConnectionIdType, NetPacket)` 与多连接 `send(in IEnumerable<ConnectionIdType>, NetPacket)`、限流 tag-8 扫描、在 TouchSocket 容器注册 `NetService` 单例或暴露内部方法供嵌套插件共享 `_pendingReplies`、`StrictRequireRequestId = false`、`_pendingReplies` + `try/catch/finally` 均校验 `getConnection(connectionId) is not null`、`OnWebSocketClosed` 清理）。
    - `Twgs.MainServer/src/netMessageHandler/NmhPublics.cs`：新增 `ReplyTarget` 重载入口，未迁移 handler 暂通过 `replyTarget.ConnectionId` 过渡调用。
  - `TinyWarsClientInVite`：
    - 修改 `src/networks/Manager.ts`：`NetworkRequestError`、`RequestOptions`、`RequestMapping`、`request()`、`requestId` 自增与回绕、断线 fail-fast、RPC/Push 分流；保留 `@deprecated send()`。
    - 修改 `src/auxiliaryTypes/CachedDataAccessor.ts` 与 `src/auxiliaryTypes/ReadResource.ts`：新增 `fetchData` + 每 key `AbortController` + 默认瞬态重试 + 代际/ABA 保护 + 提交钩子集成（`LayeredReadResource` 须校验 `_clearEpoch` 与 `_keyByCacheKey` 后执行 `writeLocal`，确保 `fetchData` 路径下 `normalizeData` 与 `LayeredReadResource.writeLocal` 仅执行一次）；在 `fetchData` 模式下移除旧的 `> 10s` 陈旧请求重发补丁；暂留旧 `reqData` / `updateOnRequestFailed` 过渡分支。
    - （可选）`src/lang/ErrorText.ts`：可按需补充 `NetService_OnWebSocketReceived_0000/0001/0002` 的友好文案映射（未补充时回退默认错误码提示）。
- **验证命令与通过标准**：
  - 人工核对 `ProtoGenerator\publish.bat` / `ErrorCodeGenerator\publish.bat` 完整输出及 `MessageCodes.ts`、`MessageContainer.ts`、`MessageContainerAccessor.cs`、`ServerErrorCode.*` diff（确认 `MessageCodes` 与 `getMessageData()` 不含 `requestId`）。
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；运行外部临时 .NET 单测验证 `withRequestId`（`0`/1 字节/5 字节 varint）与 `TryReadRequestIdFromRawFrame`（含畸形帧/越界帧/重复 tag）经 `MessageContainer.Parser.ParseFrom` 字节级完全合规。
  - 客户端：`npm run check`；更新并运行 `tests/infra-batch1.test.mjs`、`tests/network-lang-store.test.mjs`、`tests/notifications-dispatcher.test.mjs`、`tests/cached-data-accessor.test.mjs`、`tests/read-resource.test.mjs`（新增覆盖：`request()` 成功/业务 reject/`MsgCommonError`/限流/断线 fail-fast/超时/`AbortSignal`/迟到包丢弃/Push 不双触发/`uint32` 回绕跳过 0/瞬态重试 vs 业务不重试）。

#### M2 · ⭐ 样板评审停靠点：`Users` + `NormalMap`/`MapManagement` + `Misc`（53 Nmh / 54 send / 12 CDA + 删 1 Barrier / 4 重命名）
- **目标与边界**：完整跑通最有代表性的两类样板域——`Users`（登录/重连/多端同步/附带 9 推送/`MsgUserGetPublicInfoArray` 直返数组）与 `NormalMap`（缓存 `NetPacket`/`LayeredReadResource`/设计师推送）+ 基础 `Misc`（`Timer` 心跳超时 `8_000 ms`、`Common`、`GameConfigs`），**完成后停下来交用户验收 API 手感与代码风格，确认后再推进 M3–M8**。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `IGrainUser`（17 exe，含 `exeUserGetPublicInfo`/`exeUserGetBriefInfo` 升级 `ReplyTarget?` 及新增 `getEncodedUserPublicInfo()`——注意不能直接复用缓存 `MessageContainer` 的 `_encodedMsgUserGetPublicInfo.bytes`，须抽共用 `_generateUserPublicInfo()` 或独立维护 `byte[]? _encodedUserPublicInfo` 并在全部 14 处同步失效）、`GrainUser`（登录附带 9 推送在 M2 中仅 `exeMmGetReviewingMaps` 改为 `new ReplyTarget(replyTarget.ConnectionId, 0)`，其余 8 处暂传 `replyTarget.ConnectionId`，待 M3 迁 2 处、M5 迁 6 处；多端同步用 `send(this._userId, pkt, replyTarget)`）。
    - `IGrainNormalMap`（13 exe）、`IGrainNormalMapManager`（5 exe，`exeMmGetReviewingMaps` 升级 `ReplyTarget?`，非 `exe` 方法 `sendAllEnabledBriefDataVersions` 升级 `ReplyTarget`）；保留 4 处缓存 `NetPacket`。
    - **前置依赖同步升级（消除跨里程碑编译/漏回包阻塞）**：
      - `IGrainLbMrwRank.exeCommonGetRankList`（供 `misc/NmhCommonGetRankList` 调用，原计划错标 M3，且这是 `IGrainLbMrwRank` 唯一 `exe*` 方法；保留 `_encodedRankList` 缓存）；
      - `IGrainReplayManager.exeCommonGetCoStatistics`（供 `misc/NmhCommonGetCoStatistics` 调用，保留 `_encodedMsgCommonGetCoStatistics` 缓存）；
      - 4 处后续里程碑调用 `IGrainUser` 的 `Nmh` 临时适配传 `new ReplyTarget(connectionId, 0)` 保障 M2 编译通过：`NmhGmAddUserMedal`、`NmhGmSetUserPrivilege`（L124 附带推 `exeUserGetPublicInfo` 永久保持 `0`）、`NmhMpwWatchGetOngoingWarIdArray`、`NmhCampaignValidateWar`（后 3 者在 M3/M6/M7 升级为真实 `replyTarget`）。
    - `Nmh` 目录：`user/`（27，含 `NmhUserGetPublicInfoArray` 直返数组改造）、`normalMap/`（6）、`mapManagement/`（15）、`misc/`（5）。
  - `TinyWarsClientInVite`：
    - `src/internal.ts` 原位重命名：`Users_Proxy -> Users_Gateway`、`NormalMap_Model_NormalMapProxy -> NormalMap_Model_NormalMapGateway`、`Timer_TimerProxy -> Timer_TimerGateway`、`Common_Model_CommonProxy -> Common_Model_CommonGateway` 并更新全仓与测试引用（同步更新 `tests/app-core-bootstrap.test.mjs`、`tests/auth-user-store.test.mjs`、`tests/domain-read-models-m3.test.mjs`；注：`tests/board-view-transform-storage.test.mjs` 与 `tests/single-player-dual-wars.test.mjs` 仅引用 M7 的 `SpmProxy`，不在 M2 修改）。
    - `src/users/Gateway.ts`（`silentLogin` 须在 `catch` 中保留 5 个错误码 `ExeUserSilentLogin_0001/0002/0003`、`GrainUser_ExeUserSilentLogin_0000/0002` 清理 `SilentLoginToken` 后再 rethrow）+ `src/users/Model.ts`（3 CDA）+ `src/appSessions/AppCore.ts`（登录/静默登录/自动重连改 `async`/`await` + 防重入，移除 `MsgUserLoginFailed`、`MsgUserSilentLoginFailed` 全局监听；重连 `catch` 仅在 `server_error` 且非 `ExeUserLogin_DoExecute_0004` / `ExeUserSilentLogin_0000` 时 `_resetToLogin()`，遇到 `disconnected`/`timeout` 不清登录态）+ `src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts`（适配 `MsgUserGetPublicInfoArray` 直返数组）。
    - `src/normalMap/model/NormalMapGateway.ts` + `NormalMapModel.ts`（6 CDA 升级 + **拆除 `_briefDataArrayAccessor` Barrier**，直接 `await` `getBriefDataArray`，当 `neededNormalMapIdSet.size === 0` 时可跳过请求；保留 `MsgMapGetMapTag` 与 `MsgNormalMapGetBriefDataVersion` Push；无需为 `MsgNormalMapGetAllEnabledBriefDataVersions` 或 `MsgMmReviewMap` 保留 Push）。
    - `src/timer/TimerGateway.ts` + `TimerModel.ts`（心跳 `timeoutMs: 8_000`；**注意**：现行 `heartbeat()` 从未将 `_isHeartbeatAnswered` 置为 `false`，迁到 `request()` 后须捕获 rejection 避免 `unhandledrejection`，并明确超时是否触发重连，保持 `HEARTBEAT_INTERVAL_MS = 10_000` < 服务端 `_KeepAliveSecs = 20`）。
    - `src/common/model/CommonGateway.ts` + `CommonModel.ts`（1 CDA）。
    - `src/gameConfigs/Gateway.ts` + `Provider.ts`（2 CDA：`LatestVersionResource` 走网络 `request` + `suppressErrorToast: true`；`_gameConfigController` 走 HTTP `Helpers_AssetLoader.fetchBinary`，迁为 `fetchData` 且不传 `suppressErrorToast`）。
    - 更新 `tests/domain-read-models-lifecycle.test.mjs`：为断线 abort 测试挂载已连接 mock WebSocket（避免 `autoConnectNetwork: false` 下立即 reject `"not_connected"`），改写 `MsgUserLogout` 用例中 `NormalMapModel` 的旧 Barrier 双步注水，`BARRIER_MANIFEST` 计数 `7 -> 6`、`entries.length` `90 -> 89`、`publicCount` `62 -> 61`、`totalAccessors` `86 -> 85`。
    - 更新 `tests/auth-user-store.test.mjs`（L920–L922 `updateOnFailedMsgUserGet*`）与 `tests/domain-read-models-m3.test.mjs`（L539 `updateOnFailedMsgNormalMapGetBriefDataVersion` 及 `Common_Model_CommonProxy` / `NormalMap_Model_NormalMapProxy` mock，改为返回 Promise 的新 Gateway mock）。
    - 删除死 `Msg*Failed`（5）：`MsgUserLoginFailed`、`MsgUserSilentLoginFailed`、`MsgUserSetNicknameFailed`、`MsgUserSetAvatarIdFailed`、`MsgUserSetMapEditorAutoSaveTimeFailed`。
    - 保留过渡 `Msg*Failed`（3）：`MsgUserSetDiscordInfoFailed`、`MsgUserRequestEmailVerificationCodeFailed`、`MsgUserRequestPasswordVerificationCodeFailed`。
- **验证命令与通过标准**：
  - 服务端 `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`。
  - 客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/app-core-bootstrap.test.mjs` + `tests/auth-user-store.test.mjs` + `tests/domain-read-models-*.test.mjs` + `tests/network-lang-store.test.mjs` + `tests/infra-batch1.test.mjs`（以及本次重命名触及的测试）。
  - 实测/联调确认：登录附带 9 推送均 `requestId = 0`；双开标签页改昵称仅发起端收到 `requestId` 回包、另一端收到 Push 且无双倍更新；`NormalMap` 缓存包正常回填；`AppCore` 自动重连正常；后端无漏回包 Error 日志。
  - **⭐ 停靠点**：向用户展示 M2 diff 要点，确认样板写法后再启动 M3。

#### M3 · 基础业务域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GameMaster`（28 Nmh / 27 send / 5 CDA / 3 重命名）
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
    - 迁移 `src/chat/Gateway.ts`、`src/broadcasts/Gateway.ts` + `Provider.ts`（1 CDA）、`src/changeLogs/Gateway.ts`、`src/mail/model/MailGateway.ts`（保留 `MsgMailDeleteMail`、`MsgMailSetIsNew` 多标签页 Push）、`src/leaderboard/model/LeaderboardGateway.ts` + `LeaderboardModel.ts`（4 CDA）、`src/gm/model/GmGateway.ts`（同步在 `src/users/views/UserGameManagementPanel.ts` 的 `_updateGroupButtons()` / `_setUiListenerArray()` 移除 `_btnDeleteAllSpmRank` 按钮展示与 L74 点击回调——无需修改 `.exml`——后删除无后端 handler 的孤儿请求 `MsgGmDeleteSpmAllScoreAndReplay`、对应 listener 与 `Mapping.ts` 映射）。
    - 更新 `tests/broadcast-changelog-store.test.mjs`（L125–L145 `updateOnFailedMsgBroadcastGetMessageData`）与 `tests/domain-read-models-m5.test.mjs`（L1008 `updateOnFailedMsgLbSpmOverallGetRankInfo`）。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/chat-store.test.mjs` + `tests/mail-store.test.mjs` + `tests/broadcast-changelog-store.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M4 · 自定义/自由/协作房间域：`Mcr` + `Mfr` + `Ccr`（45 Nmh / 45 send / 12 CDA / 3 重命名）
- **目标与边界**：三套结构高度对称的多人房间域批量迁移，保留房间成员群发与 `_encodedMsg*GetRoomStaticInfo` 缓存复用。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `IGrainMcrManager`（3，含非 `exe` 方法 `createRoom`）/ `IGrainMcrRoom`（14，保留 1 缓存包）、`IGrainMfrManager`（3，含 `createRoom`）/ `IGrainMfrRoom`（14，保留 1 缓存包）、`IGrainCcrManager`（3，含 `createRoom`）/ `IGrainCcrRoom`（14，保留 1 缓存包）；说明：`exeChatAddMessage` 与 `exeGmDelete*Room` 已在 M3 完成升级。
    - **前置依赖同步升级（消除开战 `0002`）**：`IGrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 升级 `ReplyTarget`（`Msg{Mcr,Ccr,Mfr}StartWar.S` 带 `replyTarget`；附带推 `MsgMpwCommonBroadcastGameStart` 走 `0`）。
    - 错误路径调用 `sendRoomPlayerInfo(connectionId)` 以及 `exeDeletePlayer` 推给被踢玩家的 `Msg*ExitRoom` **保持 `requestId = 0`**。
    - `Nmh` 目录：`multiCustomRoom/`（15）、`multiFreeRoom/`（15）、`coopCustomRoom/`（15）。
    - 所有 `send(userIdSet, pkt, replyTarget)` 确保发起连接打标、同房其他玩家收 Push。
  - `TinyWarsClientInVite`：
    - `src/internal.ts` 原位重命名：`MultiCustomRoom_Model_McrProxy -> MultiCustomRoom_Model_McrGateway`、`MultiFreeRoom_Model_MfrProxy -> MultiFreeRoom_Model_MfrGateway`、`CoopCustomRoom_Model_CcrProxy -> CoopCustomRoom_Model_CcrGateway`（同步更新 `tests/app-core-bootstrap.test.mjs` 与 `tests/domain-read-models-m4.test.mjs`）。
    - 迁移 3 个 `*Gateway.ts` 与 `McrModel.ts`（4 CDA）、`MfrModel.ts`（4 CDA）、`CcrModel.ts`（4 CDA）；抽取共享 `applyMsg*` 供 RPC 与 Push 复用（保留 `Msg*GetJoinedRoomIdArray`、`Msg*GetRoomStaticInfo`、`Msg*GetRoomPlayerInfo`、`Msg*ExitRoom`、`Msg*DeleteRoom` Push）；更新 `tests/domain-read-models-m4.test.mjs` 中 MCR/MFR/CCR 对应的 `updateOnFailedMsg*` 断言（L227–L257）。
    - 删除死 `Msg*Failed`（3）：`MsgMcrCreateRoomFailed`、`MsgMcrGetRoomStaticInfoFailed`、`MsgMcrGetRoomPlayerInfoFailed`。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M5 · 排位/匹配/锦标赛域：`Mrr` + `Mmr` + `AutoTourney` + `AutoTourneyRoom`（42 Nmh / 42 send / 13 CDA / 2 重命名）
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
    - 迁移 `MrrGateway.ts` + `MrrModel.ts`（2 CDA）、`MmrGateway.ts` + `MmrModel.ts`（2 CDA）、`autoTourneys/mains/Gateway.ts` + `Provider.ts`（7 CDA）、`autoTourneys/rooms/Gateway.ts` + `Provider.ts`（2 CDA）；更新 `tests/domain-read-models-m4.test.mjs` 中 MMR/MRR/ATR 对应的 `updateOnFailedMsg*` 断言（L395–L429）。
    - 保留 `MsgMrr/Mmr/AtrDeleteRoomByServer`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings`、`Msg{Mrr,Mmr}Set*`（含 `MsgMrrSetMaxConcurrentCount` 在 MRW 超时踢出时的主动推送）、`MsgAtRegister`、`MsgAtGetPhaseInfo/TourneyInfo/GlobalSettings/FullBracketInfo/FullMapInfo/UserArray/RegistrationInfo` 及登录附带 6 个 `Mrr/Mmr` Push。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M6 · 多人战局/观战/录像域：`Mpw` + `Ww` + `Replay`（30 Nmh / 30 send / 15 CDA + 删 1 Barrier / 3 重命名）
- **目标与边界**：迁移全仓最核心的多人战局操作链路（含 `Executor.executeAndRespond`、34 个操作执行器返回委托、`Common.postProcessMpwWarOperation` 与 AI 自动操作隔离）及观战、录像域。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `Twgs.Common/src/warOperations/executors/Executor.cs`、全部 **34 个操作执行器**（`utils/{Player,System,Unit}*.cs`：`Player*` 8 + `System*` 7 + `Unit*` 19）的 `executeAndRespond` 返回委托签名与 `Common.postProcessMpwWarOperation`（同步新增 `int? requesterUserId` 与 `ReplyTarget? replyTarget` 参数；L78 复用缓存包与 L100 新生成包两处）透传 `requesterUserId` 与 `replyTarget`（真人 `exeMpwExecuteWarOperation` 传入 `replyTarget`；`checkAndHandleAutoActionRecursively` 自动回合传 `null`，严防误沾染旧 `requestId`；按 `userId == requesterUserId ? replyTarget : null` 安全打标）。
    - **修复 `GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）**：移除 `Executor.executeAndRespond` 已回错后的第二次重复错包发送，并在 `Executor.sendResponseForError` 中补充设置 `responseData.WarId`（取 `war.getWarId()`）。
    - `IGrainMpwManager`（2；`create{Mcw,Ccw,Mfw}AndBroadcast` 已在 M4 升级）、`IGrainMpwWar`（20；`exeMpwCommonMarkGrid` 已有 `string connectionId` 直接升级 `ReplyTarget`；`exeChatAddMessage*` 已在 M3 升级；私有 `sendWatchOutgoingInfo` L1616 / `sendWatchIncomingInfo` L1642 同步升级为 `ReplyTarget?`）、`IGrainReplayManager`（2 剩余：`sendAllInfoVersions`、`exeReplaySetSelfRating`；`exeCommonGetCoStatistics` 已在 M2 升级；`exeGmUpdateReplayInfo` 无需 `ReplyTarget`；保留 `_encodedMsgReplayGetAllInfoVersions` 缓存）。
    - `Nmh` 目录：`multiPlayerWar/`（23，含将 `NmhMpwWatchGetOngoingWarIdArray` 的 M2 临时 `ReplyTarget(..., 0)` 升级为真实 `replyTarget`）、`replay/`（7）。
  - `TinyWarsClientInVite`：
    - `src/internal.ts` 原位重命名：`MultiPlayerWar_Model_MpwProxy -> MultiPlayerWar_Model_MpwGateway`、`WatchWar_Model_WwProxy -> WatchWar_Model_WwGateway`、`ReplayWar_Model_RwProxy -> ReplayWar_Model_RwGateway`（同步更新 `tests/app-core-bootstrap.test.mjs`、`tests/auth-user-store.test.mjs`、`tests/war-session-controller.test.mjs`、`tests/domain-read-models-m3.test.mjs`）。
    - 迁移 `MpwGateway.ts` + `MpwModel.ts`（7 CDA，保持 `MsgMpwCommonHandleBoot` Toast 豁免）、`WwGateway.ts` + `WwModel.ts`（3 CDA）、`RwGateway.ts` + `RwModel.ts`（5 CDA 升级 + **拆除 `_replayInfoArrayAccessor` Barrier**；同步更新 `tests/domain-read-models-m3.test.mjs` L685–L690 `updateOnFailedMsgMpwCommonGetUnitStatistics` 与 `tests/domain-read-models-lifecycle.test.mjs`，改写 `RwModel` 的 `MsgUserLogout` 注水，`BARRIER_MANIFEST` `6 -> 5`、`entries.length` `89 -> 88`、`publicCount` `61 -> 60`、`totalAccessors` `85 -> 84`）。
    - 保留 `MsgMpwCommonBroadcastGameStart`、`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgReplayGetInfoVersion`、`MsgReplaySetSelfRating` Push（无需为 `MsgReplayGetAllInfoVersions` 保留 Push）。
    - 删除死 `Msg*Failed`（3）：`MsgMpwCommonContinueWarFailed`、`MsgMpwGetHalfwayReplayDataFailed`、`MsgMpwCommonGetUnitStatisticsFailed`。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/active-war-store.test.mjs` + `tests/war-session-controller.test.mjs` + `tests/domain-read-models-*.test.mjs` + 相关战局单测。

#### M7 · 单人/地图编辑/战役域：`Spm` + `Me` + `Campaign` + `CampaignManagement`（44 Nmh / 44 send / 14 CDA + 删 3 Barrier / 2 重命名）
- **目标与边界**：迁移单人模式、地图编辑器、战役玩法与管理域（注意大包保存/上传接口如 `SaveScw/Sfw/Srw`、`SubmitNormalMap`、`SetCampaignMapRawData` 可按需设 `timeoutMs: 30_000–60_000`）。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `IGrainCampaignManager`（4；私有 `_exeCmGetDesigningCampaignIdArray` L85 同步升级为 `ReplyTarget?`，L38 传 `(ReplyTarget?)null`）、`IGrainCampaign`（16；`exeCmCreateCampaignMap` L216 附带调 `exeCampaignGetMapTimestamp` 必须传 `new ReplyTarget(replyTarget.ConnectionId, 0)`）、`IGrainCampaignLeaderboard`（2，保留 2 缓存包）。
    - `NmhMeSubmitNormalMap`（L157）：将 M3 过渡适配的 `new ReplyTarget(connectionId, 0)` 更新为 `new ReplyTarget(replyTarget.ConnectionId, 0)`（严禁透传 `MsgMeSubmitNormalMap` 的 `RequestId`）；`sendMsgMeGetMapDataTimestamp` 保持 `0`。
    - `Nmh` 目录：`singlePlayerMode/`（13）、`mapEditor/`（6）、`campaign/`（11，含将 `NmhCampaignValidateWar` 的 M2 临时 `ReplyTarget(..., 0)` 升级为真实 `replyTarget`）、`campaignManagement/`（14）。
  - `TinyWarsClientInVite`：
    - `src/internal.ts` 原位重命名：`SinglePlayerMode_Model_SpmProxy -> SinglePlayerMode_Model_SpmGateway`、`MapEditor_Models_MeProxy -> MapEditor_Models_MeGateway`（同步更新 `tests/app-core-bootstrap.test.mjs`、`tests/board-view-transform-storage.test.mjs`、`tests/single-player-dual-wars.test.mjs`、`tests/war-session-controller.test.mjs`、`tests/domain-read-models-m4.test.mjs`）。
    - 迁移 `SpmGateway.ts` + `SpmModel.ts`（4 CDA 升级 + **拆除 `_dataArrayAccessor` Barrier**）、`MeGateway.ts` + `MeModel.ts`（2 CDA 升级 + **拆除 `_dataArrayAccessor` Barrier**）、`campaigns/mains/Gateway.ts` + `Provider.ts`（6 CDA 升级 + **拆除 `_campaignMapRawDataArrayAccessor` Barrier**）、`campaigns/managements/Gateway.ts` + `Provider.ts`（2 CDA）；同步更新 `tests/domain-read-models-m5.test.mjs`（L563–L566 `updateOnFailedMsgCampaignGetAllMapTimestampArray`）与 `tests/domain-read-models-lifecycle.test.mjs`（改写 `SpmModel`/`MeModel` 的 `MsgUserLogout` 注水，移除 L866–L889 的 Campaign Barrier 断线用例，`BARRIER_MANIFEST` `5 -> 2`、`entries.length` `88 -> 85`、`publicCount` `60 -> 59`、`userCount` `28 -> 26`、`totalAccessors` `84 -> 81`）。
    - 保留纯推送 `MsgCampaignGetScore` 及 `MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgCampaignValidateWar`、`MsgCmGetDesigningCampaignIdArray` Push（无需为 `MsgCampaignGetAllMapTimestampArray` 保留 Push）。
    - 保留过渡 `Msg*Failed`（1）：`MsgCampaignCreateWarFailed`（`CampaignCreateQuickSettingsPanel.ts` 仍在听）。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/single-player-dual-wars.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M8 · RogueLike 域：`RogueLike` + `RlwManagement`（38 Nmh / 38 send / 8 CDA + 删 2 Barrier / 0 重命名）
- **目标与边界**：迁移最后 1 个业务域，注意两阶段过关确认语义（`submitLevelClear` 仅代表入队成功，结果仍走 `MsgRlwLevelClearValidated` 纯推送）以及大包 `saveWar` / `submitLevelClear` / `setLevelMapRawData` 的超时放宽。
- **三仓改动清单**：
  - `TinyWarsGameServerCs`：
    - `IGrainRlwCampaignManager`（4；私有 `_exeRmGetDesigningCampaignIdArray` L90 同步升级为 `ReplyTarget?`，L41 传 `(ReplyTarget?)null`）、`IGrainRlwCampaign`（18；`exeRmCreateLevel` L272 附带调 `exeRlwGetMapTimestamp` 必须传 `new ReplyTarget(replyTarget.ConnectionId, 0)`）、`IGrainRlwLeaderboard`（1，保留 1 缓存包）、`IGrainRlwUser`（14）。
    - `Nmh` 目录：`rogueLike/`（22）、`rlwManagement/`（16）。
  - `TinyWarsClientInVite`：
    - 迁移 `src/rogueLike/mains/Gateway.ts` + `Provider.ts`（6 CDA 升级 + **拆除 `_levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor` 2 处 Barrier**，重连恢复 `recoverOnReconnect` 与存档/提交流程直接 `await` + `try/catch`）及 `src/rogueLike/managements/Gateway.ts` + `Provider.ts`（2 CDA）；同步更新 `tests/domain-read-models-lifecycle.test.mjs`（移除 L866–L889 剩余的 RogueLike Barrier 断线用例，`BARRIER_MANIFEST` `2 -> 0`、`entries.length` `85 -> 83`、`publicCount` `59 -> 58`、`userCount` `26 -> 25`、`totalAccessors` `81 -> 79`）。
    - **迁移存档/通关提交失败恢复链（避免丢失 `closeBlock()` 与 `A1036` 弹窗）**：将真实调用方 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`（`saveWar`）与 `AutoWarOpManager.ts:175`（`submitLevelClear`）改为调用 `RogueLike_Mains_Provider` 编排的 `async` 方法（或在 `Gateway.saveWar` / `submitLevelClear` 的 `catch` 中直接调用 `Provider` 的 `clearPendingSaveWarPayload()` / `closeBlock()` / `_isAwaitingValidation = false` / `A1036` 弹窗恢复逻辑），并同步更新 `tests/roguelike-m6-regression.test.mjs` 与 `tests/single-player-dual-wars.test.mjs`。
    - 保留纯推送 `MsgRlwLevelClearValidated`（含 `MsgRlwLevelClearValidatedFailed`）与 `MsgRlwGetMapTimestamp`、`MsgRmGetDesigningCampaignIdArray` Push（无需为 `MsgRlwGetAllMapTimestampArray` 保留 Push）。
    - 保留过渡 `Msg*Failed`（1）：`MsgRlwStartLevelFailed`（`RlwCampPanel.ts` 仍在听）。
    - 删除死 `Msg*Failed`（4）：`MsgRlwStartRunFailed`、`MsgRlwSaveWarFailed`、`MsgRlwSubmitLevelClearFailed`、`MsgRlwConfirmLevelClearFailed`。
- **验证命令**：服务端 `dotnet build`；客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/roguelike-m4-sync.test.mjs` + `tests/roguelike-m5-ui.test.mjs` + `tests/roguelike-m6-regression.test.mjs` + `tests/roguelike-stage-branching.test.mjs` + `tests/domain-read-models-lifecycle.test.mjs`。

#### M9 · 最终收口与全量验收
- **目标与边界**：确认 280 Nmh / 280 send / 79 ReadResource + 删 7 Barrier（原 86 CDA）/ 17 重命名已 100% 完成后，**一次性拆除全部 M1–M8 过渡代码**并完成全仓门禁验收。
- **必做清理清单**：
  1. **服务端**：
     - `NmhPublics.cs` 移除全部过渡适配，签名统一为接收 `ReplyTarget`。
     - `NetService.cs` 将 `StrictRequireRequestId` 切换为 `true`（或直接移除开关硬编码强制校验 `requestId > 0`，否则回 `MsgCommonError(NetService_OnWebSocketReceived_0000)`）。
     - 确认全仓无多余 `connectionId` 旧重载残留（纯推送单连接 `send(in ConnectionIdType, NetPacket)`、多连接 `send(in IEnumerable<ConnectionIdType>, NetPacket)` 与 `IGrainUser.kickConnections` 保留）。
  2. **客户端**：
     - `src/networks/Manager.ts` **彻底删除公开 `send()`** 与 `getMessageName()`（全仓搜索 `Networks_Manager\.send\(` 归零）。
     - `src/auxiliaryTypes/CachedDataAccessor.ts` **彻底删除旧 `reqData` / `updateOnRequestFailed` 兼容分支**与旧 `> 10s` 陈旧重发补丁（全仓搜索 `reqData\s*:` 与 `updateOnFailedMsg` 归零）。
     - `src/auxiliaryTypes/ReadResource.ts` **彻底删除 `ReadResourceController.updateOnRequestFailed`**。
     - `src/appSessions/DomainReadModelRegistry.ts` **彻底删除 `registerBarrierAccessor`**。
     - 同步更新 `tests/domain-read-model-registry.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（最终断言：83 项注册 / 58 public / 25 user / 79 `CachedDataAccessor` / 0 Barrier，同步移除 L370 `'updateOnRequestFailed'` 断言）、`tests/app-core-bootstrap.test.mjs`（L710–L713 `reqData`）、`tests/infra-batch1.test.mjs`（L151–L185 `manager.send`）、`tests/board-view-transform-storage.test.mjs`（L426–L468 `registerBarrierAccessor` / `updateOnRequestFailed`）、`tests/cached-data-accessor.test.mjs`、`tests/read-resource.test.mjs`、`tests/single-player-dual-wars.test.mjs` 等引用旧 API 或 `*Proxy` 的单测。
     - 全仓搜索确认 `*Proxy.ts` 文件数归零，仅余 **28** 个 `*Gateway.ts`（**27** 个网络 Gateway + **1** 个本地单人 `src/singlePlayerWars/LocalGateway.ts`）。
     - 全仓搜索确认 `Msg*Failed` 仅余已盘点的 6 个（5 个旧 Egret 面板过渡 + 1 个纯推送 `MsgRlwLevelClearValidatedFailed`）。
  3. **文档与技能同步**：按需更新 `TinyWarsClientInVite/AGENTS.md`（如有新增约定）及 `.agents/skills/` 相关说明；更新本文档 Section 7.1 勾选状态。
- **全量验证门禁**：
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`（区分既有 NuGet 警告与新错误）+ 外部临时 .NET 单测验证 `NetPacket` / `TryReadRequestIdFromRawFrame` / `requestId == 0` 拒收。
  - 客户端：`npm run check`、`npm run build`、运行全部 110 个单测 `node --experimental-vm-modules --test tests/*.test.mjs`。
  - 关键联调回归清单：普通 1:1 RPC、缓存 `NetPacket`（地图原图/简报/用户信息/排行榜/房间静态信息）、全局限流与单接口限流返回带 `requestId` 的错误、登录附带 9 推送（`requestId = 0`）、`MsgUserGetPublicInfoArray` 直返数组、公聊/评图聊天广播 + `MsgChatUpdateReadProgress` 推送分离（含评图委员发言）、多人战局 `MsgMpwExecuteWarOperation`（迷雾多视角隔离 + AI 自动回合隔离）、同账号双开标签页同步、断线 fail-fast + 自动重连恢复、服务端零“Missing reply”Error 日志。

---

## 7. 跨会话施工指南、进度跟踪与避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M1 · Proto + 生成器 + 错误码 + 核心底座 | `[ ]` | — |
| M2 ⭐ · 样板域（`Users` + `NormalMap` + `Misc`） | `[ ]` | 完成后须先由用户验收样板风格 |
| M3 · 基础业务域（`Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM`） | `[ ]` | — |
| M4 · 自定义/自由/协作房间域（`Mcr`/`Mfr`/`Ccr`） | `[ ]` | — |
| M5 · 排位/匹配/锦标赛域（`Mrr`/`Mmr`/`At`/`Atr`） | `[ ]` | — |
| M6 · 多人战局/观战/录像域（`Mpw`/`Ww`/`Rw`） | `[ ]` | — |
| M7 · 单人/地图编辑/战役域（`Spm`/`Me`/`Campaign`/`Cm`） | `[ ]` | — |
| M8 · RogueLike 域（`RogueLike`/`RlwManagement`） | `[ ]` | — |
| M9 · 最终收口（删 `send()`/`reqData`、强校验、全量验收） | `[ ]` | — |

### 7.2 新会话启动提示词模板
在新会话中可直接发送：
> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M1**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键避坑清单（Pitfalls）
1. **`ProtoGenerator` 构建陷阱**：`publish.bat` 不运行 `tsc`，修改 `ProtoGenerator/index.ts` 后必须先编译更新 `index.js` 再执行 `& $env:ComSpec /c publish.bat`；且 `publish.bat` 中间步骤失败仍可能退出码 `0`，务必人工检查完整终端输出和生成文件 diff。另注：被 `.gitignore` 忽略的 `protoDist/CommonProto.json` 可能保留历史运行的旧产物，直到被 `publish.bat` 覆盖。
2. **`CommonProto.proto` edition `2024`**：严禁整文件读取；`reserved` 只允许数字（禁止引号字段名）。
3. **禁止手改生成文件**：`src/proto/schema/`、`src/networks/MessageCodes.ts`、`src/utils/ServerErrorCode.ts`、`src/utils/ClientErrorCode.ts`、`Twgs.Common/src/proto/accessors/`、`Twgs.Common/src/Helpers/ServerErrorCode.cs`、`CommonProto.dll`。
4. **双 Barrel 与导出顺序**：`src/internal.ts` 导出顺序严格敏感（eager 依赖须在消费方之前），重命名 `*Proxy -> *Gateway` 时必须原地替换；核心/棋盘模块仅 import `src/internal.ts`（含 `import type`），旧 UI 面板仅 import `src/internalLegacy.ts`；每次重命名必跑 `tests/internal-modules.test.mjs`。
5. **Windows PowerShell 5.1 语法**：不支持 `&&` / `||`（用 `;` 并检查 `$LASTEXITCODE` / `$?`）；`Select-String` 不支持 `**` 递归（请先 `Get-ChildItem -Recurse`）；临时验证工程放在所有仓库目录之外并在用后清理。
6. **Git 卫生**：施工前先查三仓 `git status -s`，保留无关修改；不编辑根 `README.md`，未经明确要求不执行 stage/commit。
