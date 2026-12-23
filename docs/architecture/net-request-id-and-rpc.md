# TinyWars WebSocket 4 字节 `requestId` 帧头与全链路 RPC 改造规格与里程碑蓝图

> **文档用途**：本文档为 TinyWars 跨三仓实施 **WebSocket 4 字节小端 `requestId` 传输帧头 + 后端 `Orleans.Runtime.RequestContext` 隐式匹配与 `ExpectedMsgFieldNumber` 单次原子销账守卫 + 后端 `NetClientConnection` `Channel` 单消费者发送泵与 `ArrayPool` 零 LOH 帧头拼装 + 后端 `NmhPublics` $O(1)$ `switch` 分发 + 前端纯传输 `*Gateway.ts` 单向 DAG + 统一 `createReadResource` 单一状态机内核（原生收编 `fetchData` 并在 M9 退役 `CachedDataAccessor`）+ 独立前置 **M0** 纯机械重命名（17 个 `*Proxy.ts -> *Gateway.ts`）** 的唯一权威技术规格与多里程碑执行蓝图。后续任意新会话只需结合根目录 `AGENTS.md` 及 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）阅读本文档，即可按里程碑 **M0–M9** 独立施工与验收。
>
> **远期背景**：仓库计划接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览渲染。施工期间不并行开发其他功能、不中途上线，完工后前后端与协议统一上线，因此以架构纯净、改动面最小、领域层零污染为最高准则，同时确保每个里程碑都可独立编译、测试与运行。
>
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：
> - `TinyWarsExternals`：Protobuf 协议源（`CommonProto.proto`）、错误码源与生成器
> - `TinyWarsGameServerCs`：.NET 10 + Microsoft Orleans 9.1.2 单进程 co-hosted Silo 服务端
> - `TinyWarsClientInVite`：Vite 8 + TypeScript 6 ESM 客户端

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

以下决策已全部拍板，后续任意里程碑施工均必须严格遵守，不得私自折中或偏离：

1. **传输帧头与 Proto 契约（Transport Framing 与业务 Schema 解耦）**：
   - 所有 WebSocket 二进制帧统一采用固定 4 字节小端帧头：`[uint32 requestId (4B LE)][MessageContainer protobuf bytes]`。
   - `requestId == 0` 专留服务端主动推送（以及 M1–M8 过渡期前端旧 `Networks_Manager.send()`）；客户端 `request()` 上行维护全局单调自增 `uint32`（初始 `1`，回绕 `0xFFFFFFFF -> 1`，严格跳过 `0`，**严禁在重连/销毁连接时重置**）。
   - `NetMessage.MessageContainer` **不新增** `requestId` 字段。
   - `CommonProto.proto` 仅修改一处业务特例，消除全仓唯一“ACK + 异步推 N 单包”的查询特例：`MsgUserGetPublicInfoArray.S` 新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`，直接随响应返回数组。
   - `ProtoGenerator/index.ts` 默认**零修改**；**M1 性能观测备选**：若 290 项分布式条件类型 `RequestMapping` 导致 `npm run check` 明显变慢，可在 `ProtoGenerator/index.ts` 新增约 15 行输出扁平的 `NetMessageProtocolMap`（与 `MessageCodes.ts` 同级），编译期开销接近零。
2. **后端 `Orleans.Runtime.RequestContext` + `ExpectedMsgFieldNumber` + 单次原子销账（零领域层签名污染）**：
   - **必须使用 `Orleans.Runtime.RequestContext`**（**严禁使用裸 `AsyncLocal`**，后者无法稳定跨 Orleans Grain 激活边界传播），键值为 `[Immutable, GenerateSerializer] public sealed record RpcReplyContext(string ConnectionId, uint RequestId, int ExpectedFieldNumber)`（位于 `Twgs.Common/src/Net/RpcReplyContext.cs`）。
   - 保持全仓 **280 个 `Nmh` handler、226 个 `IGrain*` 方法、34 个 `Twgs.Common` 战局操作执行器与 822 处 `send()` 调用签名 100% 不变**，业务与战局模拟层对 `requestId` 完全无感知，后端改造在 **M1** 一次性闭环。
   - `_sendToConnection(targetConnectionId, msg)` 原子校验 4 个条件，全部满足才带 `ctx.RequestId` 发送，否则一律按 `requestId = 0` Push 发送：
     1. 当前 `RequestContext` 存在 `ctx` 且 `ctx.RequestId > 0`；
     2. `ctx.ConnectionId == targetConnectionId`（天然排除其他玩家与同账号其他标签页，物理杜绝迷雾视角/隐藏 CO 串包与多端双打标）；
     3. `msg.msgFieldNumber == ctx.ExpectedFieldNumber || msg.msgFieldNumber == NetPacket.MsgCommonErrorFieldNumber (2)`（跨消息附带推送天然不匹配、自动走 `0`）；
     4. `_pendingReplies.TryRemove((ctx.ConnectionId, ctx.RequestId), out _)` 成功（严格一次性原子销账，主回包消费后后续发包自动走 `0`）。
   - 提供显式 `INetService.push(...)` 重载（无视 `RequestContext` 恒以 `requestId = 0` 发送）以及 `RpcReplyContext.Suppress()` 作用域，**全仓仅需处理 4 处“主回包前同步 `await` 执行且可能向同连接发送相同 `msgFieldNumber`”的内部方法**：`GrainMpwWar.checkAndHandleAutoActionRecursively()` 与 `Grain{Mcr,Mfr,Ccr}Room._deleteRoom()`。
3. **后端纯净 `NetPacket` + `Channel` 单消费者发送泵 + `ArrayPool` 零 LOH 帧头拼装**：
   - 保留 **13** 个 Grain 中全部 **20** 处预编码缓存 `NetPacket` 字段/字典，**保持为纯粹的 Protobuf 字节**（不再预留前 4 字节零值帧头，不再整包拷贝 `withRequestId`）。
   - `NetPacket` 构造时通过 `Google.Protobuf.WireFormat.GetTagFieldNumber`（校验 `WireType.LengthDelimited`）记录顶层 `msgFieldNumber`，不手写位运算。
   - 将 `NetClientConnection` 现有的 `ConcurrentQueue<byte[]> + _isSendingMsg`（在 `lock` 外清 `_isSendingMsg = false` 且不复查队列空，存在随机丢唤醒导致 RPC 超时的**既有致命竞态**）替换为 `System.Threading.Channels.Channel<(uint RequestId, NetPacket Packet)>` 单消费者发送泵；4 字节小端帧头拼装下沉到发送泵中，使用 `ArrayPool<byte>.Shared.Rent(4 + payload.Length)`（`try/finally` 归还池），彻底消除缓存大包（`MapRawData`、`ReplayData`、`RankList`）的整包分配与 GC/LOH 压力。
4. **后端入口四道守卫与 `NmhPublics` $O(1)$ `switch` 分发**：
   - **帧长校验与限流 $O(1)$ 读取**：要求 `span.Length >= 4`，直接 `BinaryPrimitives.ReadUInt32LittleEndian(span[..4])` 提取 `requestId`；触发全局限流 `getLimiterForAll()` 时直接回传带该 `requestId` 的 `MsgCommonError(Common_RequestTooFrequent_0001)`。
   - **前置强校验上行 `requestId > 0`（M9 开启）**：`StrictRequireRequestId = true` 时，收到 `requestId == 0` 的上行帧直接在 `ParseFrom(span[4..])` **之前**回 `MsgCommonError(NetService_OnWebSocketReceived_0000)` 拒收（M1–M8 期间为 `false` 放行过渡 `send()`）。
   - **并发重复 `requestId` 拒收守卫**：若 `requestId > 0` 且 `_pendingReplies.TryAdd((connectionId, requestId), expectedFieldNumber)` 返回 `false`，**立即拒收**并回传带该 `requestId` 的 `MsgCommonError(NetService_OnWebSocketReceived_0003)`，**严禁进入 `handleWithGuardAsync` 或触碰已有合法请求的 `_pendingReplies` 槽位**。
   - **`NmhPublics` $O(1)$ `switch (expectedFieldNumber)` 分发**：将现有 280 条按字母序线性匹配的 `??` 链升级为按首段 `expectedFieldNumber` 的 `switch`（使用 `MessageContainer.Msg*FieldNumber` 常量），既把路由降至 $O(1)$，又从根源保证“路由到的 handler 与 `expectedFieldNumber` 100% 是同一个字段”，杜绝多字段畸形包绕过。
   - **异常与漏回包兜底**：`handleWithGuardAsync` 内部执行 `RequestContext.Set(...)` 并在 `finally` 中 `RequestContext.Remove(...)`（不在 TouchSocket 接收线程上设置）；`catch`（`0001`）与 `finally`（`0002`）均先校验 `getConnection(connectionId) is not null`；`OnWebSocketClosed` 清理该 `connectionId` 残留的 `_pendingReplies` 键。
5. **前端 `Networks_Manager.request()` 强类型 Reject 契约、编解码与日志优化**：
   - 提供强类型 `RequestMapping` / `ResponseMapping`，编译期禁止对 10 个无 `C` 的纯推送消息调用 `request()`；支持入参直接传 `C` Protobuf 实例或 `CJson`（避免大包上传 `toJson() -> fromJson()` 双重深拷贝）。
   - 成功 `resolve(sData)`；所有失败（`"server_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`）统一 `reject(NetworkRequestError)`（附带 `kind`、`msgName`、`requestId`、`errorCode?`、`response?`）。
   - 默认超时 `15_000 ms`（支持 `timeoutMs` 覆写，心跳用 `8_000 ms`，大包/存档可按需放宽到 `30_000–60_000 ms`），支持 `AbortSignal`，断线/销毁连接立即 fail-fast reject 全部在途请求。
   - **迟到包零解码丢弃**：`WebsocketConnection` 先读帧头前 4 字节小端 `requestId`，若 `requestId !== 0` 且在 `_pendingRequests` 中未命中，**直接丢弃该二进制帧，跳过 `MessageContainer.decode(rawBytes.subarray(4))`**。
   - **禁止用 `sData.toJson()` 读取 `errorCode`**：统一改用 $O(1)$ 生成 getter `getErrorCode()`；`src/Logger.ts` 新增 `checkIsLogEnabled()`，在 `WebsocketConnection.ts` 调用 `msgData?.toJson()` 前加守卫。
   - **M9** 彻底删除公开 `Networks_Manager.send()` 与 `getMessageName()`。
6. **前端 Toast 策略**：
   - `server_error` 默认自动调用 `_feedbackHandler.onServerError(errorCode)`（沿用 `MsgMpwCommonHandleBoot` 与 `Common_RequestTooFrequent_0001` 豁免）。
   - `not_connected` 默认调用 `_feedbackHandler.onSendWhileDisconnected()`（A0014）。
   - `timeout` / `aborted` / `disconnected` 不弹 Toast。
   - 支持调用方传 `suppressErrorToast: true` 关闭；全部 **78** 处网络 `ReadResource` 的后台拉取默认传 `suppressErrorToast: true`（现有 86 处 `CachedDataAccessor` 中的其余 8 处为：1 处走 HTTP `fetchBinary` 的 `GameConfig`，以及 7 处待拆除的空 Barrier）。
7. **前端 RPC / Push 正交双通道**：
   - 按 4 字节帧头分流：收到 `requestId !== 0` 时仅查找并结算 `_pendingRequests`（绝不重复转发 Push 监听器；超时/取消后的迟到包零解码直接丢弃）。
   - 收到 `requestId === 0` 时走 Push 通道（`addListeners`），且与 `request()` 复用同一纯状态更新函数 `applyMsgXxx(data)`，杜绝双倍应用与漏同步。
8. **前端读模型单一内核升级（统一 `createReadResource` 并退役 `CachedDataAccessor`）**：
   - 将现有 `createMemoryReadResource` 与 `createLayeredReadResource` 两套平行实现合并为**唯一核心状态机 `createReadResource`**（接收可选 `local?: LayeredLocalOptions`），原两个工厂名退化为薄类型包装。
   - 单一内核内置：唯一快照表、代际 + `_clearEpoch` ABA 防护（覆盖不接受 `AbortSignal` 的 HTTP 请求如 `GameConfigResource`）、每 key 唯一 `AbortController`、强类型 `KeyType` 直传（顺手删除 `_parseCampaignMapKey` / `_parseLevelMapKey` 与 `_keyByCacheKey`）、唯一 `normalizeData -> 快照写入 -> writeLocal` 提交链、以及**响应 `AbortSignal` 的 `abortableSleep(delayMs, signal)` 指数退避 + Jitter 重试**（仅针对 `timeout` 与 `Common_RequestTooFrequent_0000/0001`）。
   - **保持 `ReadResource` 100% 纯净**：**不引入** `onCommitted` 钩子去耦合旧 `Notifications_Dispatcher`。
   - **7** 处空 Barrier 在对应里程碑（M2/M6/M7/M8）直接拆除；**M9** 拆除旧 `{ accessor }` 过渡分支、`updateOnRequestFailed`、`registerBarrierAccessor` 以及整个 `src/auxiliaryTypes/CachedDataAccessor.ts`（并移除 `src/internal.ts` L92 导出）。
9. **独立前置 **M0** 重命名 + 纯传输 `*Gateway.ts` 单向 DAG**：
   - **M0** 单独抽出全仓 **17** 个 `*Proxy.ts -> *Gateway.ts` 纯机械重命名（零行为变更，保持 `src/internal.ts` 原位置不动；完成后全仓共有 **28** 个 `*Gateway.ts`：**27** 个网络 Gateway + **1** 个本地单人 `src/singlePlayerWars/LocalGateway.ts`）。
   - **M2–M8** 彻底打破 `Gateway <-> Model` 双向循环依赖，收敛为严格单向 DAG：`UI / React -> Model / Provider -> 纯传输 *Gateway.ts -> Networks_Manager`。
     - `*Gateway.ts` 为纯传输层：**严禁** import `*Model` / `*Provider` / `*Store` / `Notifications_Dispatcher`，只导出纯净 `async` RPC 函数（无状态域如 `GmGateway` 无对应 Model，可直接被调用）。
     - `*Model.ts` / `*Provider.ts` 单向 import `*Gateway.ts`（迁移各域时如 `src/internal.ts` 顺序仍为 `Model` 在 `Gateway` 之前，须把 `*Gateway` 移至 `*Model` 之前，并跑 `tests/internal-modules.test.mjs` 校验），拥有 `ReadResource`、`init()` Push 监听注册（`AppCore.bootstrap()` 改为调用 `Model.init()`）、领域 `async` 命令（调用 `Gateway` + 共享 `applyMsgXxx`）以及专供旧 Egret 面板过渡的 `@deprecated reqXxx` 薄包装。
     - **查询类 `@deprecated reqXxx(key)` 强制规范**：凡服务 `ReadResource` 的查询型 `reqXxx(key)`（如被 `UserPanel` 等直接调用的 `reqUserGetPublicInfo`），**必须**调用 `void XxxResource.load(key, true)` 写回 Model 状态，**严禁**套用 `void Gateway.getXxx(key).catch(() => {})`（否则结果被丢弃、UI 永不更新）。
     - **旧 Egret 查询通知兼容策略**：Push 路径天然持有完整 `Msg*.S`（满足 `McrRoomInfoPanel` 等直接读 `payload.msg.getRoomId()` / `getRoomPlayerInfo()` 的面板）；对少数只借查询完成触发重绘的旧面板（如 `UserPanel`、`UiMapInfo`），挂载极薄的独立兼容桥订阅 `resource.subscribeAll`，Egret 退场时整块删除。
   - 保留 **5** 个旧 Egret 面板仍在监听的 `Msg*Failed`（外加 1 个纯推送 `MsgRlwLevelClearValidatedFailed`），删除其余 **15** 个死 `Msg*Failed`（同步清理 `src/notifications/Mapping.ts`）。
10. **每里程碑可编译、可测、可运行原则**：
    - **M0**：纯前端机械重命名（零逻辑改动）。
    - **M1**：**后端一次性闭环**（仅留 `StrictRequireRequestId = false` 开关）+ Proto/ErrorCode + 前端核心底座（`@deprecated send()`、`ReadResource` 暂留互斥旧 `{ accessor }` 分支）。
    - **M2–M8**：**纯前端按域迁移**，与后端完全解耦（零后端改动、零重命名噪声）。
    - **M9**：后端 1 行开启 `StrictRequireRequestId = true` + 前端一次性拆除过渡代码并退役 `CachedDataAccessor.ts` + 全量验收。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrApp["React / AppCore\n(async/await + try/catch)"]
        LegacyPanel["Legacy Egret Panels\n(minimal transition)"]
        LegacyBridge["Thin Egret Compat Bridge\n(resource.subscribeAll;\ndelete on Egret exit)"]
        Model["Domain *Model / *Provider\n(Domain commands + Push init\n+ shared applyMsgXxx\n+ @deprecated reqXxx)"]
        ReadRes["Unified createReadResource Core (79)\n(optional local?; abortableSleep;\npure - NO Notifications_Dispatcher;\n7 barriers removed; CDA retired M9)"]
        GW["27 Pure Transport *Gateway.ts\n(async RPC only; ZERO imports of\nModel/Provider/Store/Notifications)"]
        NM["Networks_Manager & WebsocketConnection\n(4B LE header: 0=Push, >0=RPC;\nmonotonic uint32; zero-decode drop;\ngetErrorCode() O(1))"]
        ReactOrApp --> Model
        LegacyPanel -->|"reqXxx() thin wrapper\n(queries call load(key,true))"| Model
        ReadRes -.->|"subscribeAll"| LegacyBridge -.->|"re-render"| LegacyPanel
        Model --> ReadRes
        ReadRes --> GW
        Model --> GW
        GW -->|"request(msgName, c, opts)"| NM
        NM -->|"onPush (header == 0)"| Model
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9)"]
        direction TB
        WS["NetService.OnWebSocketReceived\n(1. 4B O(1) + limiter\n2. reqId==0 reject (M9: 0000)\n3. dup reqId reject (0003)\n4. RequestContext.Set in async)"]
        NMH["NmhPublics\n(O(1) switch on expectedFieldNumber)"]
        Grains["Existing 280 Nmh / 37 Grains /\n34 War Executors\n(ZERO signature changes;\nonly 4 Suppress/push sites)"]
        Send["INetService.send / broadcast / push\n(4-cond match: RequestContext +\nConnId + ExpectedField + TryRemove)"]
        Pump["NetClientConnection\n(Channel single-consumer pump +\nArrayPool 4B LE framing)"]
        Cache[("13 Grains / 20 Pure Protobuf\nNetPacket Caches\n(zero prefix, zero full copy)")]
        WS --> NMH --> Grains --> Send --> Pump
        Cache --> Send
    end

    NM <-->|"WebSocket binary frame\n[4B LE uint32 requestId][MessageContainer]"| WS
    Pump -->|"Matched conn: 4B head=requestId\nOther conns / push: 4B head=0"| NM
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
- **与 Proto 完全解耦**：`MessageContainer` 不含 `requestId` 字段。
- **抓包调试提示**：用 `protoc --decode` 解码原始 WebSocket 二进制帧时，先跳过前 4 字节即可还原标准 `MessageContainer` protobuf。
- **过渡期兼容**：M1 一次性切换前后端帧头格式；旧 `Networks_Manager.send()` 写 4 字节 `0` 头，服务端 `StrictRequireRequestId = false`（M1–M8）放行 `requestId == 0` 上行帧，M9 切换为 `true` 并在 `ParseFrom` 之前拒收。

### 3.2 `CommonProto.proto` 改动（仅业务特例）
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
   - 默认**无需修改也无需重新编译 `ProtoGenerator/index.ts`**；
   - 直接在 `../TinyWarsExternals/utils/ProtoGenerator/` 执行 `& $env:ComSpec /c publish.bat`；
   - `publish.bat` 中间步骤失败仍可能退出码 `0`，必须人工核对完整日志与生成文件 diff（确认 `MsgUserGetPublicInfoArray/S` 新增字段 `3`，且 `MessageCodes.ts`、`MessageContainer.ts`、`MessageContainerAccessor.cs` 无任何 `requestId` 字段）。被 `.gitignore` 忽略的 `protoDist/CommonProto.json` 若有历史产物，会在运行 `publish.bat` 时被覆盖。
   - **M1 备选性能开关**：若 M1 实测 `RequestMapping` 的 290 项分布式条件类型导致 `npm run check` 耗时明显增加，可在 `ProtoGenerator/index.ts` 加约 15 行（紧邻 `generateFilesForNetMessageCodes()`），生成扁平的 `NetMessageProtocolMap`（含各消息的 `c`/`s` 与是否纯推送）并重编运行。

### 3.3 `ErrorCodeGenerator` 新增错误码
文件：`../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts`（**追加到文件末尾**，避免既有枚举整数漂移），然后运行 `../TinyWarsExternals/utils/ErrorCodeGenerator/` 下的 `& $env:ComSpec /c publish.bat`：
```ts
    NetService_OnWebSocketReceived_0000, // 客户端上行 requestId 为 0 / 缺失（M9 强校验拒收）
    NetService_OnWebSocketReceived_0001, // handler 执行期发生未捕获异常兜底
    NetService_OnWebSocketReceived_0002, // handler 正常结束但未发送带对应 requestId 的回包兜底
    NetService_OnWebSocketReceived_0003, // 同一连接存在并发重复的在途 requestId，直接拒收
```

---

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`，M1 一次性闭环）

> 采用 `Orleans.Runtime.RequestContext` + `ExpectedMsgFieldNumber` + 原子销账后，全仓 **280 个 `Nmh`、226 个 `IGrain*` 方法、34 个战局操作执行器与 822 处 `send()` 调用签名全部保持零修改**；后端在 **M1** 一次性闭环（仅留 M9 的 `StrictRequireRequestId = true` 一行切换）。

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

### 4.2 纯净 `NetPacket` 与 `WireFormat` 字段号读取
修改 `Twgs.Common/src/Net/NetPacket.cs`：
```csharp
using Google.Protobuf;
using Twgs.Common.Proto;
using MessageContainer = CommonProto.NetMessage.Types.MessageContainer;

namespace Twgs.Common.Net;

public readonly struct NetPacket {
    public const int MsgCommonErrorFieldNumber = MessageContainer.MsgCommonErrorFieldNumber; // 2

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

        uint tag = 0;
        var shift = 0;
        for (var i = 0; i < protoBytes.Length && shift < 35; ++i) {
            var b = protoBytes[i];
            tag |= (uint)(b & 0x7F) << shift;
            if ((b & 0x80) == 0) {
                if (WireFormat.GetTagWireType(tag) != WireFormat.WireType.LengthDelimited) {
                    return false;
                }
                fieldNumber = WireFormat.GetTagFieldNumber(tag);
                return fieldNumber > 0;
            }
            shift += 7;
        }
        return false;
    }
}
```
- **收益**：彻底保持 `NetPacket.bytes` 为纯 Protobuf 字节，无裸包/带头包混用隐患，也无需在 `NetPacket` 层做整包拷贝；使用 `WireFormat.GetTagWireType` / `WireFormat.GetTagFieldNumber` 校验顶层消息确为 `LengthDelimited`（也可直接用 `CodedInputStream` 读 `ReadTag()`）。

### 4.3 `NetClientConnection` `Channel` 单消费者发送泵与 `ArrayPool` 4B 拼装
修改 `Twgs.Common/src/Net/INetClientConnection.cs` 与 `Twgs.MainServer/src/Net/NetClientConnection.cs`：
- **修复既有致命竞态**：现有 `checkAndSend()` 在 `while (TryDequeue)` 退出后、于 **`lock` 之外**执行 `this._isSendingMsg = false`。并发线程恰好在此间隙 `Enqueue` 并看到 `_isSendingMsg == true` 返回时，该回包会永久滞留直到下次发包（如 10s 心跳）才被捎带发送——上线 RPC 超时后会演变为随机超时 Bug。
- **新实现**：
  - `INetClientConnection` 保留 `send(NetPacket netPacket)`（内部发 `requestId = 0`）并新增 `send(uint requestId, NetPacket netPacket)`。
  - 使用 `Channel.CreateUnbounded<(uint RequestId, NetPacket Packet)>(new UnboundedChannelOptions { SingleReader = true, SingleWriter = false })` 取代 `ConcurrentQueue<byte[]> + _isSendingMsg`，构造时启动单个后台发送泵任务 `_pumpTask = Task.Run(this.runSendPumpAsync)`。
  - 发送泵内部拼装 4 字节小端帧头 + 纯 Protobuf 载荷：
    ```csharp
    var payload   = item.Packet.bytes;
    var totalLen  = 4 + payload.Length;
    var rented    = ArrayPool<byte>.Shared.Rent(totalLen);
    try {
        BinaryPrimitives.WriteUInt32LittleEndian(rented.AsSpan(0, 4), item.RequestId);
        Buffer.BlockCopy(payload, 0, rented, 4, payload.Length);
        await connection.WebSocket.SendAsync(rented.AsMemory(0, totalLen));
    } catch (Exception) {
        // 连接已关闭或发送异常，退出或忽略
    } finally {
        ArrayPool<byte>.Shared.Return(rented);
    }
    ```
  - **M1 施工核对**：编译前核对 TouchSocket `3.0.26` 的 `WebSocket.SendAsync` 对 `ReadOnlyMemory<byte>` 的确切重载（如签名为 `Task SendAsync(ReadOnlyMemory<byte>, bool endOfMessage = true)` 或 `WSDataFrame` 则按实际签名传入；若仅接受 `byte[]`，则改用每连接单消费者可扩容缓冲或按实际 API 做最小拷贝）。
  - `close()` 时调用 `this._sendChannel.Writer.TryComplete()` 并关闭 WebSocket，确保发送泵任务优雅退出、无泄漏。

### 4.4 `INetService` / `NetService` 匹配规则与显式 `push` 重载
修改 `Twgs.Common/src/Net/INetService.cs` 与 `Twgs.MainServer/src/Net/NetService.cs`：
- **所有既有 `send(...)` 与 `broadcast(...)` 方法签名 100% 保留不变**，内部统一经由 `_sendToConnection(connectionId, msg)` 自动完成匹配打标。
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
          && ((msg.msgFieldNumber == ctx.ExpectedFieldNumber) || (msg.msgFieldNumber == NetPacket.MsgCommonErrorFieldNumber))
          && this._pendingReplies.TryRemove((ctx.ConnectionId, ctx.RequestId), out _)
      ) {
          connection.send(ctx.RequestId, msg);
          return;
      }

      connection.send(0u, msg);
  }
  ```
  - 说明：
    - `_pendingReplies` 为 `private readonly ConcurrentDictionary<(ConnectionIdType ConnectionId, uint RequestId), int> _pendingReplies = new();`（值为 `expectedFieldNumber`）。
    - **为何无需任何调用点改动即可防串包**：在迷雾战局 `Common.postProcessMpwWarOperation`、`Grain{Mrr,Mmr,Atr}Room` 隐藏 CO、同账号多标签页同步以及 `foreach (userId)` 循环中，只有 `ctx.ConnectionId == connectionId`（发起请求的那一条连接）且消息号匹配时才打标并原子 `TryRemove` 消费；其他玩家、同账号其他标签页以及被消费后的二次发包均严格发 `requestId = 0` 原包。
    - **错包天然暴露**：例如 `NmhAtSetBootTimer.cs:64` 若错回 `MsgAtSetName`，因 `msgFieldNumber != ExpectedFieldNumber` 不会被销账，会在 `finally` 当场打 `Error` 日志并兜底回 `0002`（我们在 M1 直接修复该 Bug）。
    - **插件 DI 结构**：`WebSocketReceivedPlugin` / `WebSocketClosedPlugin` 为 `NetService` 私有嵌套类，当前 TouchSocket 容器仅注册了 `INetService`。施工时需在 `setupWebSocketService()` 中同步 `a.RegisterSingleton<NetService>(this);`，使接收插件、发送路径与断线插件安全共享 `_pendingReplies`。

### 4.5 `NetService.OnWebSocketReceived` 入口守卫与 `NmhPublics` $O(1)$ `switch` 分发
1. 仅处理 `WSDataType.Binary` 且 `e.DataFrame.FIN` 的帧，更新 `connection.setLastActivityTimestamp(...)`。
2. **帧长校验与 $O(1)$ 提取 `requestId`**：
   - `var span = e.DataFrame.PayloadData.Span;`
   - 若 `span.Length < 4`，直接 `return`。
   - `var requestId = BinaryPrimitives.ReadUInt32LittleEndian(span[..4]);`
   - `var protoSpan = span[4..];`
3. **全局限流**：若 `!connection.checkAndUpdateLimiter(NetRequestLimiter.getLimiterForAll())`：
   - 构造 `MsgCommonError(Common_RequestTooFrequent_0001)`，直接 `connection.send(requestId, response.createNetPacket())` 并 `return`。
4. **前置上行 `requestId > 0` 校验（位于 `ParseFrom` 之前）**：
   - 若 `StrictRequireRequestId && requestId == 0`：调用 `connection.send(0u, makeCommonError(NetService_OnWebSocketReceived_0000))` 并 `return`（**M1–M8 为 `false`，M9 改为 `true`**）。
5. **反序列化与提取 `expectedFieldNumber`**：
   - 校验 `NetPacket.TryReadFirstFieldNumber(protoSpan, out var expectedFieldNumber)`（失败则直接 `return`）。
   - `MessageContainer.Parser.ParseFrom(protoSpan)` 解码失败直接 `return`。
6. **并发重复 `requestId` 拒收守卫（保护合法在途请求不被误删）**：
   - 若 `requestId > 0 && !this._netService.tryRegisterPendingReply(connectionId, requestId, expectedFieldNumber)`：
     - 打 `Warning` 日志，**立即** `connection.send(requestId, makeCommonError(NetService_OnWebSocketReceived_0003))` 并 `return`（**绝不进入 `handleWithGuardAsync`，绝不移除已有合法请求槽位**）。
7. **异步托管执行（在 async 方法内部设置 `RequestContext`）**：
   ```csharp
   private async Task handleWithGuardAsync(
       ConnectionIdType connectionId,
       uint             requestId,
       int              expectedFieldNumber,
       MessageContainer container
   ) {
       if (requestId > 0) {
           RequestContext.Set(RpcReplyContext.Key, new RpcReplyContext(connectionId, requestId, expectedFieldNumber));
       } else {
           RequestContext.Remove(RpcReplyContext.Key);
       }

       try {
           await NmhPublics.handle(this, this._OrleansClusterClient, connectionId, expectedFieldNumber, container);
       } catch (Exception ex) {
           if ((requestId > 0) && this._pendingReplies.TryRemove((connectionId, requestId), out _)) {
               if (this.getConnection(connectionId) is { } conn) {
                   this._Logger.LogError(ex, "Unhandled exception while handling request {RequestId} (field {ExpectedField}) on {ConnectionId}", requestId, expectedFieldNumber, connectionId);
                   conn.send(requestId, createCommonErrorPacket(ServerErrorCode.NetService_OnWebSocketReceived_0001));
               }
           } else {
               this._Logger.LogError(ex, "Unhandled exception while handling request {RequestId} (field {ExpectedField}) on {ConnectionId}", requestId, expectedFieldNumber, connectionId);
           }
       } finally {
           RequestContext.Remove(RpcReplyContext.Key);
           if ((requestId > 0)
               && this._pendingReplies.TryRemove((connectionId, requestId), out _)
               && (this.getConnection(connectionId) is { } conn)
           ) {
               this._Logger.LogError("Missing reply for request {RequestId} (field {ExpectedField}) on {ConnectionId}", requestId, expectedFieldNumber, connectionId);
               conn.send(requestId, createCommonErrorPacket(ServerErrorCode.NetService_OnWebSocketReceived_0002));
           }
       }
   }
   ```
   - `OnWebSocketClosed` 清理 `_pendingReplies` 中所有 `key.ConnectionId == connectionId` 的残留项，防止断线内存泄漏。
8. **`NmhPublics.handle` 升级为 $O(1)$ `switch (expectedFieldNumber)`**：
   - 将现有 280 条按字母序线性匹配的 `??` 链重构为：
     ```csharp
     public static Task handle(
         INetService                          netService,
         IClusterClient                       clusterClient,
         in ConnectionIdType                  connectionId,
         int                                  expectedFieldNumber,
         in NetMessage.Types.MessageContainer msg
     ) => expectedFieldNumber switch {
         MessageContainer.MsgAtCreateTourneyFieldNumber => msg.MsgAtCreateTourney?.C.handle(netService, clusterClient, connectionId) ?? Task.CompletedTask,
         // ... 其余 279 个 case，全部使用 MessageContainer.Msg*FieldNumber 常量 ...
         _ => Task.CompletedTask,
     };
     ```
   - **双重收益**：消除 280 步线性判空开销，并杜绝攻击者构造包含两个字段的畸形 `MessageContainer` 导致“首字段 `expectedFieldNumber` 与实际路由 handler 不一致”。

### 4.6 后端精准改动清单（仅 4 处 `Suppress`/`push` + 5 处既有 Bug + 20 处缓存保留核对）

1. **全仓仅 4 处同消息重入隔离点（M1 完成）**：
   - `Twgs.Grains.Common/src/Wars/GrainMpwWar.cs`：`checkAndHandleAutoActionRecursively()`（L1157）方法体使用 `using (RpcReplyContext.Suppress())`（防止 `exeMpwExecuteWarOperation` 在执行真人操作前先执行自动操作，把自动操作的 `MsgMpwExecuteWarOperation` 误打标为真人请求的 `requestId`）。
   - `Twgs.Grains.Common/src/Rooms/GrainMcrRoom.cs`（L977）、`GrainCcrRoom.cs`（L978）、`GrainMfrRoom.cs`：`_deleteRoom()` 内发送 `Msg*GetRoomStaticInfo` 改为调用 `this._netService.push(...)`（防止 `exeGetRoomStaticInfo` 在 `_checkAndInit` 发现房间过期时触发删房把删房空通知误打标）。
   - *已核查排除*：`GrainAtrRoom._deleteRoom`（L318）、`GrainMmrRoom._deleteRoom`（L334）、`GrainMrrRoom._deleteRoom`（L334）均不发网络包，无需处理。
   - *自动隔离说明*：`GrainUser` 登录附带 9 推、8 处 `MsgChatUpdateReadProgress`、12 处 `GrainAutoTourney*` 内部 `exeAtGet*`、2 处战役/肉鸽时间戳、`NmhMeSubmitNormalMap -> Chat`、`Grain*Room` 错误分支 `sendRoomPlayerInfo`、`exeDeletePlayer` 被踢通知、`exe*SetBannedCoIdArray` 附带 `GetRoomPublicInfo`、`create*AndBroadcast` 附带 `BroadcastGameStart` 均因消息号不同或连接不同或主回包已销账而**自动走 `requestId = 0`，无需任何改动**。

2. **5 处既有后端 Bug 必修清单（M1 一并修复）**：
   1. **`NmhUserGetPublicInfoArray` 直返数组改造**：移除原有“先回空 ACK 再 fire-and-forget 推 N 个 `MsgUserGetPublicInfo.S`”模式。在 `IGrainUser` 新增 `Task<byte[]?> getEncodedUserPublicInfo()`；**注意** `GrainUser._encodedMsgUserGetPublicInfo`（L1607–L1634）缓存的是外层 `MessageContainer` 的 `NetPacket` 而非裸 `UserPublicInfo` 字节，因此须抽取共用 `_generateUserPublicInfo()` 辅助方法，或单独维护 `byte[]? _encodedUserPublicInfo` 并在现有全部 **14** 处 `_encodedMsgUserGetPublicInfo = null` 同步置空。`NmhUserGetPublicInfoArray` 并发拉取存在用户的 `UserPublicInfo` 填入 `responseData.UserPublicInfoArray` 后单次返回。
   2. **`GrainChatMapReview.exeChatAddMessage`（L64–L79）**：地图委员会成员（`requesterUserId != toTarget`）发言时，目前对发起者的发包在未 await 的 `_ = Task.WhenAll(taskList)` 异步任务中，必触发 `Missing reply (0002)`。必须将对发起者的 `this._netService.send(requesterUserId, encodedResponse)` 提到同步路径，并在异步委员广播循环中排除 `requesterUserId`。
   3. **`NmhGmUpdateReplayInfo`（L53–L64）**：目前在 `for` 循环中每命中一条发一次 `MsgGmUpdateReplayInfo.S`（0 条命中触发 `0002`，多条命中后续包被客户端丢弃且易超 15s）。改为校验通过并置 `isGenerating = true` 后**立即回单次 ACK**，再在后台任务执行循环并用 `try/finally` 重置 `isGenerating = false`。
   4. **`GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）与 `Executor.sendResponseForError`（L168–L181）**：移除 `Executor.executeAndRespond` 已回错返回 `null` 后的第二次重复 `MsgMpwExecuteWarOperation` 错误包发送，并在 `Executor.sendResponseForError` 中补充设置 `responseData.WarId = war.getWarId()`（取 `war.getWarId()`）保持错误包字段一致。
   5. **`NmhAtSetBootTimer.cs:64` 拼写 Bug**：错误回包目前误构造成 `response.MsgAtSetName`，应改为 `response.MsgAtSetBootTimer`。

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

## 5. 前端网络、读模型与纯 Gateway DAG 架构规范（`TinyWarsClientInVite`）

### 5.1 `Logger`、`WebsocketConnection` 与 `Networks_Manager.request()` 双通道

#### A. `src/Logger.ts` 与 `src/networks/WebsocketConnection.ts` 改动
1. **`src/Logger.ts`**：新增导出 `export function checkIsLogEnabled(): boolean { return LOG_LEVEL <= LogLevel.Log; }`，避免关闭日志时调用方仍执行昂贵的 `toJson()`。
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
// （若 M1 实测 tsc 编译耗时显著增加，改为由 ProtoGenerator 输出扁平 NetMessageProtocolMap）
export type RequestMapping = {
    [M in NonNullable<ReturnType<MessageContainer["getMessageData"]>> as
        M extends { getC(): infer C }
            ? (NonNullable<C> extends object ? ReturnType<M["getSchemaName"]> : never)
            : never
    ]: M extends { getC(): infer C }
        ? Parameters<NonNullable<C>["loadJson"]>[0] | NonNullable<C>
        : never;
};

export function request<K extends keyof RequestMapping>(
    msgName : K,
    payload : RequestMapping[K],
    options?: RequestOptions,
): Promise<ResponseMapping[K]>;
```
- **避免发送端双重深拷贝**：支持直接传 `C` Protobuf 实例（通过 `container.setMsgXxx(...)` 或对应 setter 挂载并直接 `encode()`）或 `CJson`（走 `MessageContainer.fromJson`），消除大地图/战局操作/存档上传路径上先 `.toJson()` 再 `fromJson()` 的无谓深拷贝。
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
4. 编码业务体 `encodedPayload` 并调用 `connection.sendFrame(requestId, encodedPayload)`（日志打印直接用入参 `msgName`，彻底消灭 `getMessageName`）。
5. 登记 `_pendingRequests.set(requestId, entry)` 并挂载超时定时器（默认 `15_000 ms`）与 `signal.addEventListener("abort", ..., { once: true })`。
6. `initConnection()` 向 `WebsocketConnection` 传入 `shouldDecodeRequestId: (reqId) => _pendingRequests.has(reqId)`，让超时/取消后的迟到包在解码前即被丢弃。
7. `_onConnectionClosed` / `_onConnectionErrored` / `destroyConnection` → 清空 `_pendingRequests` 并全部 fail-fast `reject("disconnected")`（不重复弹 Toast）。
8. **收包路由 `dispatchWithContainer(container, requestId = 0)`**（保留默认值 `0` 兼容存量 Push 单测）：
   - **当 `requestId !== 0`（RPC 回包通道）**：取出并删除 `_pendingRequests.get(requestId)`，未命中直接丢弃；清理定时器与 `abort` 监听；若 `msgData instanceof MsgCommonError`、或 `msgName !== entry.msgName`（纵深防御）、或 `sData == null`、或 `_getResponseErrorCode(sData)` 非 `0`，按 Toast 策略提示并 `reject(NetworkRequestError("server_error", ...))`；否则 `resolve(sData)`。**直接 `return`，绝不转发给 Push 监听器**。
   - **当 `requestId === 0`（Push 通道）**：维持既有 `addListeners` 分发逻辑（错误提示检查同样改用 `_getResponseErrorCode(sData)`）。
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
> **共享更新函数准则**：凡既能通过 `request()` 拿到回包、也能通过 Push 收到的消息，一律在 `*Model.ts` / `*Provider.ts` 内抽取单一纯函数 `applyMsgXxx(data)`，在领域 `async` 命令拿到 `Gateway` 返回值后与 Push 监听回调中共同调用（`requestId !== 0` 不走 Push，两端严格只更新一次）。

### 5.3 统一 `createReadResource` 单一状态机内核（收编 `fetchData`、纯化无 `onCommitted`、退役 `CachedDataAccessor`）
修改 `src/auxiliaryTypes/ReadResource.ts`（将现有 `Memory` 与 `Layered` 两套平行实现合并为唯一核心 `createReadResource`；M1–M8 期间暂保留互斥旧 `{ accessor }` 分支与 `src/auxiliaryTypes/CachedDataAccessor.ts` 供未迁移域编译通过，**M9 一次性移除旧分支并删除 `CachedDataAccessor.ts`**）：

1. **统一配置项签名**（原生模式，供已迁移的 79 处 `ReadResource` 使用）：
   ```ts
   export interface LayeredLocalOptions<KeyType, DataType, VersionType = unknown> {
       readonly getVersion?                 : (key: KeyType) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<VersionType>>;
       readonly isLocalFresh?               : (localData: DataType, version: VersionType, key: KeyType) => boolean;
       readonly readLocal                   : (key: KeyType) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
       readonly writeLocal                  : (key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => Promise<void>;
       readonly hydrateStaleLocal?          : boolean; // 默认 true
       readonly returnNullOnMissingVersion? : boolean; // 默认 true
   }

   export interface ReadResourceFetchOptions<KeyType, DataType, VersionType = unknown, CacheKey extends ReadResourceKey = ReadResourceKey> {
       readonly fetchData        : (key: KeyType, signal: AbortSignal) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
       readonly normalizeKey?    : (key: KeyType) => CacheKey;
       readonly normalizeData?   : (data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
       readonly dataExpireTime?  : number;    // 默认 999999（秒）
       readonly maxRetryCount?   : number;    // 默认 5
       readonly retryDelayMs?    : number;    // 默认 1000（指数退避基数）
       readonly shouldRetry?     : (error: unknown) => boolean;
       readonly getRetryDelayMs? : (attempt: number, baseDelayMs: number) => number; // 便于单测注入确定性延迟
       readonly local?           : LayeredLocalOptions<KeyType, DataType, VersionType>;
   }
   ```
   - `createMemoryReadResource` 与 `createLayeredReadResource` 保留为薄类型包装，内部统一委托给唯一内核 `createReadResource`。
   - **纯化原则**：**不提供** `onCommitted` 等通知回调钩子，彻底杜绝 `ReadResource` 与旧 `Notifications_Dispatcher` 耦合。
2. **单一状态机核心不变量**：
   - 唯一快照表 `_snapshotDict`、唯一代际表 `_generationDict`（配合 `_clearEpoch` 做全量 ABA 保护，覆盖不接受 `AbortSignal` 的 HTTP 请求如 `GameConfigResource` 的 `Helpers_AssetLoader.fetchBinary`）、唯一在途管线 `_inFlightDict`；
   - 每个在途 key 持有唯一 `AbortController`，在 `abortPending(key)`、外部 `setData(key)`（Push 热更新到达）或 `clearMemory()` 时统一 `controller.abort()`，覆盖预检/IDB、网络请求与重试等待全阶段；
   - **强类型 `KeyType` 直传**：`fetchData(key, signal)` 直接接收原始 `KeyType`，顺手消灭 `_parseCampaignMapKey` / `_parseLevelMapKey` 与 `_keyByCacheKey`；
   - **单一写入与提交流水线**：`fetchData` resolve 且校验 `_isPipelineCurrent` 通过后，按严格顺序执行一次：`normalizeData` → 写入 `_snapshotDict` + `hub.notify` → `local?.writeLocal`；
   - 移除原 `CachedDataAccessor.getData()` 中与 `15s` RPC 超时冲突的 `> 10s` 陈旧请求重发补丁。
3. **默认瞬态重试 + 指数退避 + Jitter + `abortableSleep`**：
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

   function abortableSleep(delayMs: number, signal: AbortSignal): Promise<void> {
       if (signal.aborted) {
           return Promise.resolve();
       }
       return new Promise<void>((resolve) => {
           const timer = globalThis.setTimeout(() => {
               signal.removeEventListener("abort", onAbort);
               resolve();
           }, delayMs);
           const onAbort = (): void => {
               globalThis.clearTimeout(timer);
               resolve();
           };
           signal.addEventListener("abort", onAbort, { once : true });
       });
   }
   ```
   - `attempt` 从 `1` 到 `maxRetryCount`（默认 `5`）；**退避等待必须经由 `abortableSleep(delayMs, signal)`**，防止 `abortPending` / `clearMemory` / Push `setData` 到达时残留未清理 timer。
   - 其他确定性业务错误、`not_connected`、`disconnected`、`aborted` 立即失败不重试。
4. **7 处空 `reqData` Barrier 的拆除计划**：
   - **M2（1 处）**：`NormalMapModel._briefDataArrayAccessor`；
   - **M6（1 处）**：`RwModel._replayInfoArrayAccessor`；
   - **M7（3 处）**：`SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；
   - **M8（2 处）**：`RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。
5. **生命周期与单测计数演进**：
   - `tests/domain-read-models-lifecycle.test.mjs` 逐里程碑递减：
     - `BARRIER_MANIFEST`：`7 -> M2: 6 -> M6: 5 -> M7: 2 -> M8/M9: 0`
     - `entries.length`：`90 -> M2: 89 -> M6: 88 -> M7: 85 -> M8/M9: 83`
     - `publicCount`：`62 -> M2: 61 -> M6: 60 -> M7: 59 -> M8/M9: 58`
     - `userCount`：`28 -> M7: 26 -> M8/M9: 25`
     - 旧 `CachedDataAccessor` 计数：`86 -> M2: 85 -> M6: 84 -> M7: 81 -> M8: 79 -> M9` 退役后改验 `ReadResource` 数量为 `79`。
   - **M2** 须为 `domain-read-models-lifecycle.test.mjs` 注入已连接 mock WebSocket（避免 `autoConnectNetwork: false` 下 `request()` 立即 reject `"not_connected"`）。

### 5.4 纯传输 `*Gateway.ts` + 领域 `*Model.ts`/`*Provider.ts` 单向 DAG 与旧 Egret 兼容桥
严格收敛为单向依赖：**`React / Egret -> *Model / *Provider -> 纯传输 *Gateway -> Networks_Manager`**。

```ts
// ── 1. 纯传输层 src/users/Gateway.ts（零 Model/Provider/Store/Notifications 导入！）──
import { Helpers_Sha1Generator, Networks_Manager } from "../internal.ts";

export async function login(
    account       : string,
    rawPassword   : string,
    isAutoRelogin : boolean,
    options?      : Networks_Manager.RequestOptions,
): Promise<Networks_Manager.ResponseMapping["MsgUserLogin"]> {
    return await Networks_Manager.request("MsgUserLogin", {
        account       : account,
        password      : Helpers_Sha1Generator.b64_sha1(rawPassword),
        isAutoRelogin : isAutoRelogin,
    }, options);
}

export async function getPublicInfo(
    userId   : number,
    options? : Networks_Manager.RequestOptions,
): Promise<Networks_Manager.ResponseMapping["MsgUserGetPublicInfo"]> {
    return await Networks_Manager.request("MsgUserGetPublicInfo", {
        userId : userId,
    }, options);
}

// ── 2. 领域层 src/users/Model.ts（单向 import Users_Gateway；拥有 ReadResource、Push init 与领域命令）──
const _userPublicInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, UserPublicInfo>({
    fetchData : async (userId, signal) => {
        const res = await Users_Gateway.getPublicInfo(userId, { signal, suppressErrorToast : true });
        return res.getUserPublicInfo() ?? null;
    },
});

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

// 变更类领域命令（供 AppCore / 未来 React 调用，失败直接 reject NetworkRequestError）
export async function login(
    account       : string,
    rawPassword   : string,
    isAutoRelogin : boolean,
    options?      : Networks_Manager.RequestOptions,
): Promise<Networks_Manager.ResponseMapping["MsgUserLogin"]> {
    const data = await Users_Gateway.login(account, rawPassword, isAutoRelogin, options);
    applyMsgUserLogin(data);
    Notifications_Dispatcher.dispatch("MsgUserLogin", { msg : data }); // 旧 Egret 退场后删除
    return data;
}

// ── 3. 旧 Egret 过渡薄包装（按类型区分，严禁混用模板！）──
// 3a. 变更类：2 行吞掉 rejection，杜绝触发 AppCore 的 window.unhandledrejection
/** @deprecated Legacy Egret panel wrapper; remove after React migration. */
export function reqLogin(account: string, rawPassword: string, isAutoRelogin: boolean): void {
    void login(account, rawPassword, isAutoRelogin).catch(() => {});
}

// 3b. 查询类（服务 ReadResource）：MUST 转发到 XxxResource.load(key, true) 写回 Model！
// 严禁写 `void Users_Gateway.getPublicInfo(userId).catch(() => {})`（结果会被直接丢弃！）
/** @deprecated Legacy Egret panel wrapper; remove after React migration. */
export function reqUserGetPublicInfo(userId: number): void {
    void UserPublicInfoResource.load(userId, true);
}

// 3c. 仅对 5 个仍被旧 Egret 面板监听的 Msg*Failed，在薄包装 .catch 内精确派发：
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
- **极薄 Egret 查询通知兼容桥**：
  - 依赖完整 `Msg*.S` 对象的面板（如 `McrRoomInfoPanel` 读取 `payload.msg.getRoomId()` / `getRoomPlayerInfo()`）继续由 Push 路径在 `applyMsg*` 之后派发真实 `Msg*.S`；
  - 少数仅借查询完成触发重绘的旧面板（如 `UserPanel`、`UiMapInfo`、`UserMpwStatisticsPanel`、`UserSettingsPanel`、`UserProfileSettingsPanel`），在独立的兼容桥模块（或过渡期 `Model` 底部明确标注的 legacy 区域）通过 `resource.subscribeAll` 触发面板刷新或定向桥接，保持 `ReadResource` 100% 纯净；未来 React 退场 Egret 时一次性整块删除。
- **无 Model 的纯无状态域**：如 `GmGateway.ts` 直接导出纯 `async` RPC 函数；若旧面板 `UserGameManagementPanel` 仍需 `req*` 薄包装，过渡期暂留在调用侧或独立小包装函数内，避免污染纯 `Gateway`。

### 5.5 17 个 `*Proxy.ts -> *Gateway.ts` 重命名全量清单（独立 **M0** 执行）
> **M0 约束**：纯机械重命名（零行为变更），保持 `src/internal.ts` **原行号位置不变**。待 **M2–M8** 逐域打破 `Gateway <-> Model` 循环依赖时，再把当前排在 `*Model` 之后的 `*Gateway` 移到 `*Model` 之前（与现有 `AutoTourneys`/`Broadcasts`/`Campaigns`/`ChangeLogs`/`GameConfigs`/`RogueLike` 顺序对齐，每次修改必跑 `tests/internal-modules.test.mjs`）。
>
> **全仓引用实测**：17 个 `*Proxy` 命名空间在 `src/` 下共 **486 处引用（123 个文件）**，在 `tests/` 下共涉及 **8 个测试文件**：`app-core-bootstrap.test.mjs`、`auth-user-store.test.mjs`、`board-view-transform-storage.test.mjs`、`domain-read-models-m3.test.mjs`、`domain-read-models-m4.test.mjs`、`domain-read-models-m5.test.mjs`、`single-player-dual-wars.test.mjs`、`war-session-controller.test.mjs`（其余匹配 `Proxy` 的测试文件系 JS 原生 `Proxy`，勿误改）。

| 逻辑域归属 | 旧文件路径 | 旧 `src/internal.ts` 行号与导出名 | 新文件路径 | 新导出名 |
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
| **删除** | `MsgRlwSaveWarFailed` | M8 | 真实调用方为 `SpwTopPanel.ts:326` / `SpwWarMenuPanel.ts:175`，迁至 `Provider` 编排的 `async` 方法并保留 `clearPendingSaveWarPayload()` 与 `GrainUser_Rlw_0047` 的 `A1036` 弹窗恢复后再删除（更新 `tests/roguelike-m6-regression.test.mjs`） |
| **删除** | `MsgRlwSubmitLevelClearFailed` | M8 | 真实调用方为 `AutoWarOpManager.ts:175`，迁至 `Provider` 编排的 `async` 方法并保留 `closeBlock()` / `_isAwaitingValidation = false` 与 `NmhRlw_0024` 的 `A1036` 弹窗恢复后再删除（更新 `tests/roguelike-m6-regression.test.mjs`、`tests/single-player-dual-wars.test.mjs`） |
| **删除** | `MsgRlwConfirmLevelClearFailed` | M8 | 无人监听 |

> 删除每条 `Msg*Failed` 时，须同步移除 `src/notifications/Mapping.ts` 中对应的类型映射。

---

## 6. 里程碑拆分与详细执行计划（M0–M9）

### 6.1 里程碑总览与体量核对

| 里程碑 | 主题 | 后端改动 | 前端 `send` | 前端 `ReadResource`（79 升级 + 删 7 Barrier） | 重命名 `Proxy→Gateway` | 状态 |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| **M0** | **独立纯机械重命名 PR**：17 个 `*Proxy.ts -> *Gateway.ts`（零行为变更） | 无 | 0 | 0 | 17 | `[ ]` |
| **M1** | **后端一次性闭环**（`RequestContext` + `Channel` + `ArrayPool` + `switch` + 4 处隔离 + 5 处 Bug）+ Proto/错误码 + 前端核心底座 | **100% 闭环**（除 M9 开关） | 0 | 0 | 0 | `[ ]` |
| **M2 ⭐** | 纯前端样板域：`Users` + `NormalMap`/`MapManagement` + `Misc`（**评审停靠点**） | 无 | 54 | 12 + 删 1 Barrier | 0 | `[ ]` |
| **M3** | 纯前端基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GameMaster` | 无 | 27 | 5 | 0 | `[ ]` |
| **M4** | 纯前端房间域：`Mcr` + `Mfr` + `Ccr` | 无 | 45 | 12 | 0 | `[ ]` |
| **M5** | 纯前端排位/匹配/锦标赛域：`Mrr` + `Mmr` + `AutoTourney` + `AutoTourneyRoom` | 无 | 42 | 13 | 0 | `[ ]` |
| **M6** | 纯前端战局/观战/录像域：`Mpw` + `Ww` + `Replay` | 无 | 30 | 15 + 删 1 Barrier | 0 | `[ ]` |
| **M7** | 纯前端单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `CampaignManagement` | 无 | 44 | 14 + 删 3 Barrier | 0 | `[ ]` |
| **M8** | 纯前端 RogueLike 域：`RogueLike` + `RlwManagement` | 无 | 38 | 8 + 删 2 Barrier | 0 | `[ ]` |
| **M9** | 最终收口：服务端 1 行切 `StrictRequireRequestId = true`、删 `send()`、退役 `CachedDataAccessor.ts`、全量验收 | 1 行开关 | 0 | 0 | 0 | `[ ]` |
| **合计** | **全仓覆盖核对** | **M1 闭环 + M9 开关** | **280** | **79 + 删 7 Barrier = 原 86** | **17** | — |

> 说明：前端 `GmGateway.ts`（9）中 `MsgGmDeleteSpmAllScoreAndReplay` 无后端 handler（`src/users/views/UserGameManagementPanel.ts` L74 的 `_btnDeleteAllSpmRank` 仍在调用），M3 从 `_updateGroupButtons()` / `_setUiListenerArray()` 移除该无效按钮展示与点击回调（无需改 `.exml`）后一并删除。后端 280 个 `Nmh` handler 在 M1 随 `NmhPublics` `switch` 一次性升级完毕（其中 `gameMaster/` 比前端多出 2 个未调用 handler `NmhGmGenerateReplayStatistics`、`NmhGmSetUserPassword`；前端 `Users` 多出 1 个因 `reqLogin` 与 `reqRawLogin` 共用 `MsgUserLogin`）。由于 M2–M8 完全与后端解耦，**M2 评审通过后，前端各域可按 React 迁移优先级灵活重排顺序**。

---

### 6.2 逐里程碑施工卡片

#### M0 · 独立纯机械重命名：`17 *Proxy.ts -> *Gateway.ts`（零行为变更）
- **目标与边界**：仅重命名 17 个 `*Proxy.ts` 文件与对应 `src/internal.ts` 导出名，更新 `src/`（486 处引用 / 123 个文件）及 8 个测试文件；**不改任何业务逻辑、不调整 `src/internal.ts` 导出顺序、不碰后端与 Externals**。
- **验证命令**：
  - `npm run check`
  - `node --experimental-vm-modules --test tests/internal-modules.test.mjs`
  - 全量客户端单测：`node --experimental-vm-modules --test tests/*.test.mjs`
  - 搜索确认 `src/` 与 `tests/` 不再存在 17 个旧 `*Proxy` 文件或命名空间引用。

#### M1 · 后端一次性闭环 + Proto + 错误码 + 前端核心底座
- **目标与边界**：完成 4 字节小端帧头协议、业务 proto 字段、4 个新错误码、**全后端一次性闭环**（零领域层签名污染），以及前端 `Networks_Manager.request()` 与统一 `createReadResource` 单一状态机底座；不迁移任何前端具体业务域。
- **三仓改动清单**：
  - `TinyWarsExternals`：
    - `utils/ProtoGenerator/protoSrc/CommonProto.proto`：**仅**新增 `MsgUserGetPublicInfoArray.S.userPublicInfoArray = 3`（不改 `MessageContainer`），运行 `& $env:ComSpec /c publish.bat`。
    - `utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts`：末尾追加 `NetService_OnWebSocketReceived_0000/0001/0002/0003` 并运行 `publish.bat`。
  - `TinyWarsGameServerCs`：
    - 新增 `Twgs.Common/src/Net/RpcReplyContext.cs`（`Orleans.Runtime.RequestContext` + `[Immutable, GenerateSerializer]` + `Suppress()`）。
    - 修改 `Twgs.Common/src/Net/NetPacket.cs`（保持纯 Protobuf 字节 + `WireFormat.GetTagFieldNumber` / `WireType.LengthDelimited` 读取 `msgFieldNumber`）。
    - 修改 `Twgs.Common/src/Net/INetClientConnection.cs` 与 `Twgs.MainServer/src/Net/NetClientConnection.cs`（`Channel<(uint RequestId, NetPacket Packet)>` 单消费者发送泵修复 `_isSendingMsg` 丢唤醒竞态 + `ArrayPool<byte>.Shared` 4B LE 帧头拼装，编译前核对 TouchSocket `3.0.26` 的 `SendAsync` 重载）。
    - 扩展 `Twgs.Common/src/Net/INetService.cs` 与 `Twgs.MainServer/src/Net/NetService.cs`（保留全部现有 `send`/`broadcast` 签名；新增 `push`/`pushBroadcast` 重载；`_sendToConnection` 4 条件原子匹配；TouchSocket DI 注册 `NetService` 单例；帧长 `< 4` 守卫 + `BinaryPrimitives.ReadUInt32LittleEndian` + 限流携带 `requestId` + `StrictRequireRequestId = false` + 并发重复 `requestId` 拒收 `0003` + `handleWithGuardAsync` 内 `RequestContext.Set/Remove` + `catch` `0001` / `finally` `0002` 校验连接存活 + `OnWebSocketClosed` 清理）。
    - 重构 `Twgs.MainServer/src/netMessageHandler/NmhPublics.cs`（改为按 `expectedFieldNumber` 的 $O(1)$ `switch` 分发）。
    - **4 处同消息重入隔离**：`GrainMpwWar.checkAndHandleAutoActionRecursively()`（L1157）加 `using (RpcReplyContext.Suppress())`；`Grain{Mcr,Mfr,Ccr}Room._deleteRoom()` 发送 `Msg*GetRoomStaticInfo` 改用 `this._netService.push(...)`。
    - **5 处既有后端 Bug 修复**：`NmhUserGetPublicInfoArray` + `IGrainUser.getEncodedUserPublicInfo()`（含 14 处缓存同步置空或抽 `_generateUserPublicInfo()`）、`GrainChatMapReview.exeChatAddMessage`（L64–L79）、`NmhGmUpdateReplayInfo`（L53–L64）、`GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）+ `Executor.sendResponseForError` 补 `WarId`、`NmhAtSetBootTimer.cs:64`。
  - `TinyWarsClientInVite`：
    - `src/Logger.ts`：新增 `checkIsLogEnabled()`。
    - `src/networks/WebsocketConnection.ts`：`sendFrame(requestId, payload)`、预读 4B LE `requestId`、`shouldDecodeRequestId` 迟到包零解码丢弃、`Logger.checkIsLogEnabled()` 守卫 `msgData?.toJson()`。
    - `src/networks/Manager.ts`：`NetworkRequestError`、`RequestOptions`、`RequestMapping`（支持 `C` 实例或 `CJson`）、`request()`、全局单调 `_nextRequestId`、断线 fail-fast、RPC/Push 分流、`_getResponseErrorCode(sData)` 调 `getErrorCode()`；保留 `@deprecated send()`（写 4B `0` 帧头）。
    - `src/auxiliaryTypes/ReadResource.ts`：重构出唯一核心状态机 `createReadResource`（可选 `local?: LayeredLocalOptions`，原 `createMemoryReadResource`/`createLayeredReadResource` 退化为薄包装，ABA 防护、每 key `AbortController`、强类型 `KeyType` 直传、`abortableSleep` 指数退避 + jitter、**不引入 `onCommitted`**）；暂留互斥旧 `{ accessor }` 过渡分支与 `CachedDataAccessor.ts`。
    - （可选）`src/lang/ErrorText.ts`：补充 `NetService_OnWebSocketReceived_0000/0001/0002/0003` 文案映射。
- **验证命令与通过标准**：
  - 人工核对 `ProtoGenerator\publish.bat` / `ErrorCodeGenerator\publish.bat` 完整输出及 diff。
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；运行外部临时 .NET 单测验证：`NetPacket` 纯 proto + `WireFormat`、`NetClientConnection` `Channel` 高并发发送不丢唤醒 + `ArrayPool` 4B 帧头正确性、重复 `requestId` 返回 `0003` 且不删已有槽位、`RequestContext` 匹配与 `ExpectedMsgFieldNumber` 错包拦截、`MsgCommonError` 放行、4 处 `Suppress`/`push` 恒发 `0`。
  - 客户端：`npm run check`（**记录编译耗时**；若 290 项条件类型 `RequestMapping` 明显拖慢编译，触发 3.2 中的 `NetMessageProtocolMap` 备选优化）；适配 `tests/infra-batch1.test.mjs` / `tests/network-lang-store.test.mjs` 的 mock WebSocket 4B 帧头；更新运行 `tests/notifications-dispatcher.test.mjs`、`tests/cached-data-accessor.test.mjs`、`tests/read-resource.test.mjs`（覆盖 4B 帧头编解码、迟到包零解码、`request()` 全分支、`uint32` 回绕跳过 0、`C` 实例直传、`getErrorCode()` 无 `toJson()`、`createReadResource` 统一内核 + ABA + `abortableSleep` 重试取消与确定性错误不重试）。

#### M2 · ⭐ 样板评审停靠点（纯前端）：`Users` + `NormalMap`/`MapManagement` + `Misc`（54 send / 12 ReadResource + 删 1 Barrier）
- **目标与边界**：完整跑通纯传输 `*Gateway.ts` + `*Model.ts` 单向 DAG 样板——`Users`（登录/重连/多端同步/`MsgUserGetPublicInfoArray` 直返数组）、`NormalMap`（`LayeredReadResource`/拆 Barrier）与基础 `Misc`（`Timer` 心跳 `8_000 ms`、`Common`、`GameConfigs`），**完成后停下来交用户验收样板风格，确认后再推进 M3–M8**。
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 将 `src/internal.ts` 中 `Users_Gateway`、`NormalMap_Model_NormalMapGateway`、`Timer_TimerGateway`、`Common_Model_CommonGateway` 调整到对应 `*Model` 之前以对齐单向 DAG。
  - 4 个纯 `*Gateway.ts`（`users/Gateway.ts`、`normalMap/model/NormalMapGateway.ts`、`timer/TimerGateway.ts`、`common/model/CommonGateway.ts`）与 `gameConfigs/Gateway.ts` 剥离全部 Model/Store/Notification/init 依赖，仅导出纯净 `async` RPC 函数。
  - 全部 12 处 `ReadResource` 升级为原生 `{ fetchData }`（无 `onCommitted`），`AppCore.bootstrap()` 改为调用对应 `Model.init()` / `Provider.init()` 注册 Push。
  - `src/users/Model.ts`（3 `ReadResource` + `silentLogin` 保留 5 个错误码 `ExeUserSilentLogin_0001/0002/0003`、`GrainUser_ExeUserSilentLogin_0000/0002` 清理 `SilentLoginToken` 后 rethrow + 查询 `reqUserGetPublicInfo` 等薄包装**必须走 `void XxxResource.load(key, true)`** + 极薄 Egret `subscribeAll` 兼容桥满足 `UserPanel`/`UserSettingsPanel`/`UserProfileSettingsPanel`/`UserMpwStatisticsPanel`）、`src/appSessions/AppCore.ts`（登录/静默登录/自动重连改 `async`/`await` + 防重入，移除 `MsgUserLoginFailed`/`MsgUserSilentLoginFailed` 监听；重连 `catch` 仅在 `server_error` 且非 `ExeUserLogin_DoExecute_0004`/`ExeUserSilentLogin_0000` 时 `_resetToLogin()`）、`src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts`（适配 `MsgUserGetPublicInfoArray` 直返数组）。
  - `src/normalMap/model/NormalMapModel.ts`（6 `ReadResource` 升级 + **拆除 `_briefDataArrayAccessor` Barrier**，直接 `await` `getBriefDataArray`，`neededNormalMapIdSet.size === 0` 时跳过请求；保留 `MsgMapGetMapTag` 与 `MsgNormalMapGetBriefDataVersion` Push；为 `UiMapInfo` 等挂载极薄 `subscribeAll` 兼容桥）。
  - `src/timer/TimerModel.ts`（心跳 `timeoutMs: 8_000`，捕获 rejection 防 `unhandledrejection`，保持 `HEARTBEAT_INTERVAL_MS = 10_000` < 服务端 `_KeepAliveSecs = 20`）、`src/common/model/CommonModel.ts`（1 `ReadResource`）、`src/gameConfigs/Provider.ts`（2 `ReadResource`：`LatestVersionResource` 走网络 `suppressErrorToast: true`；`_gameConfigController` 走 HTTP `fetchBinary` 不传 `suppressErrorToast`，依赖统一内核 ABA 防护）。
  - 更新 `tests/domain-read-models-lifecycle.test.mjs`（注入已连接 mock WebSocket、改写 `NormalMapModel` 注水、`BARRIER_MANIFEST` `7 -> 6`、`entries.length` `90 -> 89`、`publicCount` `62 -> 61`、`totalAccessors` `86 -> 85`）、`tests/auth-user-store.test.mjs`（L920–L922）、`tests/domain-read-models-m3.test.mjs`（L539 及 mock）。
  - 删除死 `Msg*Failed`（5）：`MsgUserLoginFailed`、`MsgUserSilentLoginFailed`、`MsgUserSetNicknameFailed`、`MsgUserSetAvatarIdFailed`、`MsgUserSetMapEditorAutoSaveTimeFailed`。
  - 保留过渡 `Msg*Failed`（3）：`MsgUserSetDiscordInfoFailed`、`MsgUserRequestEmailVerificationCodeFailed`、`MsgUserRequestPasswordVerificationCodeFailed`。
- **验证命令与通过标准**：
  - 客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/app-core-bootstrap.test.mjs` + `tests/auth-user-store.test.mjs` + `tests/domain-read-models-*.test.mjs` + `tests/network-lang-store.test.mjs` + `tests/infra-batch1.test.mjs`。
  - 联调确认：登录附带 9 推送均 `requestId = 0`；双开标签页改昵称仅发起端收 `requestId` 回包、另一端收 Push 且无双倍更新；`NormalMap` 缓存包正常回填；`AppCore` 自动重连正常；后端无 `0002` 或错包日志。
  - **⭐ 停靠点**：向用户展示 M2 diff 要点，确认样板写法后再启动 M3–M8。

#### M3 · 纯前端基础业务域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GameMaster`（27 send / 5 ReadResource）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 迁移 `chat/`、`broadcasts/`（1 `ReadResource`）、`changeLogs/`、`mail/model/`（保留 `MsgMailDeleteMail`/`MsgMailSetIsNew` 多标签页 Push）、`leaderboard/model/`（4 `ReadResource`）、`gm/model/` 为纯 `*Gateway.ts` 单向 DAG（`src/internal.ts` 将 `Mail_Model_MailGateway`/`Leaderboard_Model_LeaderboardGateway` 移至对应 Model 之前，Push 注册迁至各 `Model/Provider.init()`）。
  - 从 `src/users/views/UserGameManagementPanel.ts` 的 `_updateGroupButtons()` / `_setUiListenerArray()` 移除无效按钮 `_btnDeleteAllSpmRank`（L74），无需改 `.exml`，一并删除孤儿请求 `MsgGmDeleteSpmAllScoreAndReplay`、对应 listener 与 `Mapping.ts` 映射。
  - 更新 `tests/broadcast-changelog-store.test.mjs`（L125–L145）与 `tests/domain-read-models-m5.test.mjs`（L1008）。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/chat-store.test.mjs` + `tests/mail-store.test.mjs` + `tests/broadcast-changelog-store.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M4 · 纯前端自定义/自由/协作房间域：`Mcr` + `Mfr` + `Ccr`（45 send / 12 ReadResource）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 迁移 `Mcr`（4 `ReadResource`）、`Mfr`（4 `ReadResource`）、`Ccr`（4 `ReadResource`）为纯 `*Gateway.ts` 单向 DAG（调整 `src/internal.ts` 导出顺序）；抽取共享 `applyMsg*` 供 RPC 与 Push 复用（Push 路径继续派发真实 `Msg*.S` 满足 `McrRoomInfoPanel` 等面板读取 `payload.msg`）；查询类 `req*` 转发至 `Resource.load(key, true)`；更新 `tests/domain-read-models-m4.test.mjs`（L227–L257）。
  - 删除死 `Msg*Failed`（3）：`MsgMcrCreateRoomFailed`、`MsgMcrGetRoomStaticInfoFailed`、`MsgMcrGetRoomPlayerInfoFailed`。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M5 · 纯前端排位/匹配/锦标赛域：`Mrr` + `Mmr` + `AutoTourney` + `AutoTourneyRoom`（42 send / 13 ReadResource）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 迁移 `Mrr`（2 `ReadResource`）、`Mmr`（2 `ReadResource`）、`autoTourneys/mains/`（7 `ReadResource`）、`autoTourneys/rooms/`（2 `ReadResource`）为纯 `*Gateway.ts` 单向 DAG（调整 `src/internal.ts` 顺序）；保留 `Msg{Mrr,Mmr,Atr}DeleteRoomByServer`、`Msg{Mrr,Mmr,Atr}*`、`MsgAtRegister`、`MsgAtGet*` 及登录附带 6 个 `Mrr/Mmr` Push；更新 `tests/domain-read-models-m4.test.mjs`（L395–L429）。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M6 · 纯前端多人战局/观战/录像域：`Mpw` + `Ww` + `Replay`（30 send / 15 ReadResource + 删 1 Barrier）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 迁移 `Mpw`（7 `ReadResource`，保持 `MsgMpwCommonHandleBoot` Toast 豁免；`executeWarOperation` 可直接传 `WoContainer` 实例免 `.toJson()`）、`Ww`（3 `ReadResource`）、`Rw`（5 `ReadResource` 升级 + **拆除 `_replayInfoArrayAccessor` Barrier**）为纯 `*Gateway.ts` 单向 DAG（调整 `src/internal.ts` 顺序）。
  - 保留 `MsgMpwCommonBroadcastGameStart`、`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgReplayGetInfoVersion`、`MsgReplaySetSelfRating` Push。
  - 更新 `tests/domain-read-models-m3.test.mjs`（L685–L690）与 `tests/domain-read-models-lifecycle.test.mjs`（改写 `RwModel` 的 `MsgUserLogout` 注水，`BARRIER_MANIFEST` `6 -> 5`、`entries.length` `89 -> 88`、`publicCount` `61 -> 60`、`totalAccessors` `85 -> 84`）。
  - 删除死 `Msg*Failed`（3）：`MsgMpwCommonContinueWarFailed`、`MsgMpwGetHalfwayReplayDataFailed`、`MsgMpwCommonGetUnitStatisticsFailed`。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/active-war-store.test.mjs` + `tests/war-session-controller.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M7 · 纯前端单人/地图编辑/战役域：`Spm` + `Me` + `Campaign` + `CampaignManagement`（44 send / 14 ReadResource + 删 3 Barrier）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 大包保存/上传（`SaveScw/Sfw/Srw`、`SubmitNormalMap`、`SetCampaignMapRawData`）按需设 `timeoutMs: 30_000–60_000` 并优先直传 `C` 实例。
  - 迁移 `Spm`（4 `ReadResource` + **删 `_dataArrayAccessor`**）、`Me`（2 `ReadResource` + **删 `_dataArrayAccessor`**）、`campaigns/mains/`（6 `ReadResource` + **删 `_campaignMapRawDataArrayAccessor`**，利用强类型 `KeyType` 直传顺手删 `_parseCampaignMapKey`）、`campaigns/managements/`（2 `ReadResource`）为纯 `*Gateway.ts` 单向 DAG（调整 `src/internal.ts` 顺序）。
  - 更新 `tests/domain-read-models-m5.test.mjs`（L563–L566）与 `tests/domain-read-models-lifecycle.test.mjs`（改写 `SpmModel`/`MeModel` 的 `MsgUserLogout` 注水，移除 L866–L889 的 Campaign Barrier 断线用例，`BARRIER_MANIFEST` `5 -> 2`、`entries.length` `88 -> 85`、`publicCount` `60 -> 59`、`userCount` `28 -> 26`、`totalAccessors` `84 -> 81`）。
  - 保留纯推送 `MsgCampaignGetScore` 及 `MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgCampaignValidateWar`、`MsgCmGetDesigningCampaignIdArray` Push。
  - 保留过渡 `Msg*Failed`（1）：`MsgCampaignCreateWarFailed`（`CampaignCreateQuickSettingsPanel.ts` 仍在听）。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/single-player-dual-wars.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M8 · 纯前端 RogueLike 域：`RogueLike` + `RlwManagement`（38 send / 8 ReadResource + 删 2 Barrier）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 大包 `saveWar` / `submitLevelClear` / `setLevelMapRawData` 放宽超时并优先直传 `C` 实例；保持两阶段过关确认语义（`submitLevelClear` 仅代表入队成功，结果走 `MsgRlwLevelClearValidated` 纯推送）。
  - 迁移 `rogueLike/mains/`（6 `ReadResource` + **删 `_levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`**，顺手删 `_parseLevelMapKey`）与 `rogueLike/managements/`（2 `ReadResource`）为纯 `*Gateway.ts` 单向 DAG。
  - 迁移存档/通关失败恢复链：`SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`（`saveWar`）与 `AutoWarOpManager.ts:175`（`submitLevelClear`）改为调用 `RogueLike_Mains_Provider` 编排的 `async` 方法，保留 `clearPendingSaveWarPayload()` / `closeBlock()` / `_isAwaitingValidation = false` / `A1036` 弹窗恢复逻辑；更新 `tests/roguelike-m6-regression.test.mjs`、`tests/single-player-dual-wars.test.mjs`。
  - 更新 `tests/domain-read-models-lifecycle.test.mjs`（移除 L866–L889 剩余的 RogueLike Barrier 断线用例，`BARRIER_MANIFEST` `2 -> 0`、`entries.length` `85 -> 83`、`publicCount` `59 -> 58`、`userCount` `26 -> 25`、`totalAccessors` `81 -> 79`）。
  - 保留纯推送 `MsgRlwLevelClearValidated`（含 `MsgRlwLevelClearValidatedFailed`）与 `MsgRlwGetMapTimestamp`、`MsgRmGetDesigningCampaignIdArray` Push。
  - 保留过渡 `Msg*Failed`（1）：`MsgRlwStartLevelFailed`（`RlwCampPanel.ts` 仍在听）。
  - 删除死 `Msg*Failed`（4）：`MsgRlwStartRunFailed`、`MsgRlwSaveWarFailed`、`MsgRlwSubmitLevelClearFailed`、`MsgRlwConfirmLevelClearFailed`。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/roguelike-m4-sync.test.mjs` + `tests/roguelike-m5-ui.test.mjs` + `tests/roguelike-m6-regression.test.mjs` + `tests/roguelike-stage-branching.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M9 · 最终收口与全量验收
- **必做清理清单**：
  1. **服务端**：`NetService.cs` 将 `StrictRequireRequestId` 切换为 `true`（或直接移除开关，在 `ParseFrom` 之前强制拒收 `requestId == 0` 并回 `NetService_OnWebSocketReceived_0000`）。
  2. **客户端**：
     - `src/networks/Manager.ts` 彻底删除公开 `send()` 与 `getMessageName()`（全仓搜索 `Networks_Manager\.send\(` 归零）。
     - `src/auxiliaryTypes/ReadResource.ts` 彻底删除旧 `{ accessor }` 过渡分支与 `ReadResourceController.updateOnRequestFailed`。
     - 删除 `src/auxiliaryTypes/CachedDataAccessor.ts`，移除 `src/internal.ts` L92 导出（全仓搜索 `CachedDataAccessor`、`reqData\s*:` 与 `updateOnFailedMsg` 归零）。
     - `src/appSessions/DomainReadModelRegistry.ts` 彻底删除 `registerBarrierAccessor`。
     - 确认全仓 `*Gateway.ts` 零 `Model/Provider/Store/Notifications_Dispatcher` 反向依赖。
     - 将 `tests/cached-data-accessor.test.mjs` 核心用例并入 `tests/read-resource.test.mjs` 后删除旧文件；同步更新 `tests/domain-read-model-registry.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（最终断言：83 项注册 / 58 public / 25 user / 79 `ReadResource` / 0 Barrier，移除 L370 `'updateOnRequestFailed'` 断言）、`tests/app-core-bootstrap.test.mjs`（L710–L713 `reqData`）、`tests/infra-batch1.test.mjs`（L151–L185 `manager.send`）、`tests/board-view-transform-storage.test.mjs`（L426–L468 `registerBarrierAccessor`/`updateOnRequestFailed`）。
     - 全仓确认 `*Proxy.ts` 归零（仅余 **28** 个 `*Gateway.ts`），`Msg*Failed` 仅余已盘点的 6 个。
  3. **文档与技能同步**：按需更新 `AGENTS.md` / `.agents/skills/` 及本文档 Section 7.1 进度表。
- **全量验证门禁**：
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + 外部临时 .NET 单测验证 `requestId == 0` 前置拒收 `0000`、重复 `requestId` 拒收 `0003`、`Channel` 高并发发送与 `ArrayPool` 帧头、`RequestContext` 跨 Grain 传播与 4 处 `Suppress`/`push`。
  - 客户端：`npm run check`、`npm run build`、运行全部 `node --experimental-vm-modules --test tests/*.test.mjs`。
  - 关键联调回归清单：普通 1:1 RPC、迟到包零解码丢弃、20 处缓存 `NetPacket`、全局/单接口限流回带 `requestId` 错误、登录附带 9 推送（`requestId = 0`）、`MsgUserGetPublicInfoArray` 直返数组、聊天广播 + `MsgChatUpdateReadProgress` 分离（含评图委员发言）、多人战局 `MsgMpwExecuteWarOperation`（迷雾多视角隔离 + AI 自动回合隔离）、同账号双开标签页同步、断线 fail-fast + 自动重连恢复、服务端零 `0002` 与零错包日志。

---

## 7. 跨会话施工指南、进度跟踪与避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0 · 独立纯机械重命名（17 `*Proxy.ts -> *Gateway.ts`） | `[ ]` | — |
| M1 · 后端一次性闭环 + Proto + 错误码 + 前端核心底座 | `[ ]` | — |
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
> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键避坑清单（Pitfalls）
1. **必须用 `Orleans.Runtime.RequestContext`，严禁裸 `AsyncLocal`**：裸 `AsyncLocal` 不能稳定跨 Orleans Grain 激活传播；`RpcReplyContext` 须标记 `[Immutable, GenerateSerializer]`，且必须在 `handleWithGuardAsync` 内 `Set` / `finally` 中 `Remove`。
2. **并发重复 `requestId` 必须直接拒收（`0003`）**：`_pendingReplies.TryAdd` 返回 `false` 时绝不能继续进入 `handleWithGuardAsync`，否则重复请求的 `finally` 会把合法在途请求的 `_pendingReplies` 槽位删掉并误发 `0002`。
3. **`NetClientConnection` 发送泵与 `ArrayPool`**：务必移除 `lock` 外清 `_isSendingMsg = false` 的既有竞态，改为 `Channel` 单消费者泵，并在 `finally` 中归还 `ArrayPool<byte>.Shared` 租借的缓冲；M1 需先核对 TouchSocket `3.0.26` 的 `SendAsync` 参数重载。
4. **查询类 `@deprecated reqXxx` 必须走 `Resource.load(key, true)`**：如 `UserPanel` 等直接调用 `reqUserGetPublicInfo(userId)` 期望强刷 Model；若只包 `void Gateway.getPublicInfo(userId).catch(() => {})` 会丢弃结果、UI 永不更新。
5. **保持 `ReadResource` 纯净，切勿塞 `onCommitted`**：如 `McrRoomInfoPanel` 直接读 `payload.msg.getRoomId()` / `getRoomPlayerInfo()`（完整 `Msg*.S`）；Push 路径天然持有真实 `S`，少数借查询重绘的旧面板用极薄 `resource.subscribeAll` 兼容桥过渡。
6. **指数退避必须用 `abortableSleep(delayMs, signal)`**：防止 `abortPending` / `clearMemory` / Push `setData` 到达时残留未清理的重试 timer。
7. **`ProtoGenerator` 验证陷阱**：`publish.bat` 中间步骤失败仍可能退出码 `0`，运行后务必人工检查完整输出与生成文件 diff（确认无 `requestId` 混入 `MessageCodes.ts` / `MessageContainer.ts`）。
8. **禁止用 `sData.toJson()` 读取 `errorCode`，发送端大包避免 `.toJson() -> fromJson()`**：收包通道统一走 $O(1)$ `getErrorCode()`，日志打印 `msgData?.toJson()` 前先判 `Logger.checkIsLogEnabled()`；大包上传优先直传 `C` 实例。
9. **双 Barrel 与导出顺序**：M0 保持 `src/internal.ts` 原位置不变；M2–M8 打破 `Gateway <-> Model` 循环依赖时把 `*Gateway` 调整到 `*Model` 之前，核心/棋盘模块仅 import `src/internal.ts`（含 `import type`），旧 UI 面板仅 import `src/internalLegacy.ts`，每次必跑 `tests/internal-modules.test.mjs`。
10. **Windows PowerShell 5.1 与 Git 卫生**：不支持 `&&` / `||`（用 `;` 并检查 `$LASTEXITCODE` / `$?`）；`CommonProto.proto` edition `2024` 禁整文件读且 `reserved` 只用数字；禁手改生成文件；临时验证工程放仓库外并用后删除；未要求时勿 stage/commit。
