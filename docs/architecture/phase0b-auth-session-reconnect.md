# Phase 0B：安全认证、Session Token、断线重连同步与无头 AuthController 设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前的 **Phase 0B** 全栈设计与实施细节，包括：PBKDF2 慢哈希与存量密码平滑迁移、可撤销 Session Token（MySQL `UserSession`）、移除客户端 `localStorage` 明文密码与 `Sha1Generator`、独立 `MsgUserLoginBySessionToken` 协议与精细化吊销策略、断线自动重连 `isAutoRelogin` 轻量全补与按路由 SWR 标脏刷新、无头 `AppSessions_AuthController` 与 5 个旧认证面板零 `.exml` 改动接线、分阶段实施清单与自动化/真机联调验收方案。  
> **对齐状态**：已于 2026-12-27 完成三仓只读核查并通过 `/grill-me` 确认全部 7 项核心决策，可直接进入实施。  
> **前置假设**：[phase0a-react-runtime-hardening.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0a-react-runtime-hardening.md)（Phase 0A）全部阶段已完成并验收通过（Kestrel 原生 RFC 6455 Ping/Pong 保活与客户端前后台心跳协同已到位）。

---

## 1. 背景、目标、已确认的 7 项关键决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端正计划将除**战场棋盘**与**全屏交互式地图预览**外的全部 UI 重构为 **React + Tailwind**（不做 URL 路由），Egret 仅保留战场棋盘与地图预览渲染。  
在进入 Phase 0C（拆分 `Core` / `Board` Barrel 并安装 React/Tailwind）之前，当前认证与重连链路存在以下结构性隐患：

1. **明文密码落盘与无盐 SHA-1**：客户端将明文密码写入 `localStorage` 并在登录/注册/改密/转正时只做无盐 `b64_sha1`；服务端 `User.password`（`VARCHAR(27)`）直接存储与比对无盐 SHA-1。
2. **缺少可撤销会话凭据**：常规账号断线重连强依赖内存/本地明文密码；游客 `silentToken` 本质是静态 `${account}:${password}`；`MsgUserRegister.S` 与 `MsgGmSetUserPassword.S` 会回传密码。
3. **邮箱重置密码校验顺序漏洞**：`GrainUser.exeUserResetPasswordWithEmail` 在核验验证码与过期时间之前先判断 `if (this._password != newPassword)`，可被用于无验证码探测新密码是否与旧密码相同。
4. **断线自动重连状态陈旧**：`isAutoRelogin == true` 时服务端跳过 `UserSelfInfo` 与全部 9 条轻量登录推送，客户端断线仅 `abortPending()` 不标脏，切到 React 常驻订阅组件后会长期展示过期数据。
5. **认证逻辑散落旧 Egret 面板**：登录、注册、游客转正、改密、邮箱重置密码的校验、存储读写与 RPC 触发分散在 5 个旧面板里，无法直接复用于未来的 React 页面。

### 1.2 已确认的 7 项关键决策（2026-12-27）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | Phase 0B 范围与兼容边界 | **标准 Phase 0B** | 涵盖 PBKDF2 慢哈希 + Session Token + 清除 `localStorage` 明文密码 + `isAutoRelogin` 轻量全补与按路由标脏刷新 + 无头 `AuthController`。三仓同步部署，仅保证存量 MySQL 数据无缝迁移，**不兼容未升级老客户端**。 |
| 2 | 密码慢哈希算法 | **.NET 10 原生 PBKDF2-HMAC-SHA256** | 使用 `Rfc2898DeriveBytes.Pbkdf2`（16B 随机盐、32B 派生密钥、默认 `600_000` 次迭代、PHC 自描述格式 `$pbkdf2-sha256$i=600000$<b64salt>$<b64hash>`），零新增 NuGet 依赖；恒定时间比对 `CryptographicOperations.FixedTimeEquals`；计算走 `Task.Run` 避免阻塞 Orleans Grain 单线程调度器。 |
| 3 | 密码线上传输与存量迁移 | **WSS 直传原始密码 + 服务端三格式验密透明升级** | 客户端移除 `Helpers_Sha1Generator` 与 `Users_Proxy.reqRawLogin`，经 WSS/TLS 直传原始密码。写路径（注册/转正/改密/邮箱重置/GM 改密）校验 `6..20` 位 `[0-9a-zA-Z_]`；登录路径放宽为 `1..64` 非空串防锁历史边缘账号。服务端 `PasswordHasher` 兼容标准 `$pbkdf2-sha256$`、种子行 `$pbkdf2-sha256-legacysha1$`、存量 27 字符 `b64_sha1`，后两者验密通过后原地升级为标准 `$pbkdf2-sha256$`。`StoreForUser.init()` 通过 `INFORMATION_SCHEMA.COLUMNS` 幂等将 `User.password` 扩容至 `VARCHAR(255)`。 |
| 4 | Session Token 持久化、TTL 与轮换 | **单一不透明可撤销 Token + 分级滑动 TTL + 不做每次重连轮换** | 32B 密码学随机字节 Base64Url（43 字符）；MySQL 新表 `UserSession` 仅存 `SHA-256(token)`（`BINARY(32) UNIQUE`）。持久会话（勾选记住）：30 天闲置滑动 / 90 天绝对上限；临时会话（未勾选或游客重连会话）：24 小时闲置滑动 / 7 天绝对上限。不做每次重连强制轮换，天然兼容多标签页并发与弱网重连；每账号上限 `10` 条活跃会话（按 `lastUsedTime` LRU 淘汰）。 |
| 5 | 冷启动/刷新交互与游客凭据 | **停留在登录页 + 零 `.exml` 改动过渡 + 游客保留 `silentToken`（方案 A）** | 刷新/冷启动不自动进大厅，停留在登录页由用户点击登录触发 Token 快速登录。旧 `UserLoginPanel` 零 `.exml` 改动：本地有已保存 Session 时预填账号、密码框留空，未改账号且密码为空时点登录走 Token 快速登录，输密码或改账号则走账密登录，取消勾选“记住”即清除本地持久化 Token。游客保留永不过期 `silentToken`（随机密钥经 PBKDF2 存入 `User.password` 并兼容升级老游客），登录后同发临时 `SessionToken` 供断线自动重连（`AppCore` 重连单轨化为 `MsgUserLoginBySessionToken`），且游客登录不覆盖正式账号本地保存的 Session。 |
| 6 | 多端与会话吊销策略 | **精细化吊销（对齐现有多端行为）** | `UserConnectionMap` / `INetService` 维护 `connectionId -> sessionId` 映射。主动 `MsgUserLogout` 仅吊销当前连接的 `sessionId` 不踢其他设备；自助改密 `MsgUserSetPassword` 与游客转正 `MsgUserCompleteAccount` 吊销该账号全部旧会话、为当前连接换发新 `SessionToken` 并踢出其他连接；邮箱重置密码 `MsgUserResetPasswordWithEmail` 与 GM 改密 `MsgGmSetUserPassword` 吊销全部会话并全端踢下线。顺带修复邮箱重置密码先比对新旧密码再验验证码的漏洞；`MsgUserRegister.S` 与 `MsgGmSetUserPassword.S` 停止回传密码。 |
| 7 | Proto 形态、`isAutoRelogin` 同步与 `AuthController` | **独立 `MsgUserLoginBySessionToken` + 轻量全补与按路由 SWR 标脏 + 无头 `AuthController`** | 新增 `MsgUserLoginBySessionToken`（`MessageContainer` tag `48`）及独立限流器与错误码。服务端 `isAutoRelogin=true` 同样返回 `UserSelfInfo` 与全部 9 条轻量登录推送（仅跳过 `LoginCount` 自增）。客户端 `DomainReadModelRegistry` 新增 `ReconnectPolicy` 与 `handleReconnected()` 标脏易变读模型（`clearData: false` SWR），`AppCore` 按当前 `NavigationStore.currentRoute` 立即重拉热资源。新建 `AppSessions_AuthController` 统一接入 `AppCore` 与全部 5 个旧认证面板，启动时清理遗留 `localStorage` 明文密码键。 |

### 1.3 显式非目标（Non-Goals）
以下事项不属于 Phase 0B，**施工时严禁顺手改动**：
- **Phase 0C**：使用 `BoardViewFactory` 断开 `internal.ts` 内 Model -> View 硬依赖、拆分 `internalCore.ts` 与 `internalBoard.ts`、安装 React/Tailwind、`tsconfig.json` / `eslint.config.ts` `.tsx` 规则改造、`PanelOpenDataMap`、收口全局 `window.*`。
- **Phase 0D**：大厅红点聚合接口（`LobbyBadgeStore`）、聊天 `sinceMessageId` 增量拉取、一级大厅入口全面收口 `NavigationStore`、`BwCursorView` 快捷键剥离、`WarHudStore` / `MeEditorStore`、`LocalGateway` 返回值统一。
- 修改任何 `.exml` 皮肤或 `src/assets/resource/AllSkins.json`；修改根 `README.md`；未获明确指令时执行 `git stage/commit`。
- 新增 REST/HTTP 鉴权端点或 Cookie（保持纯 WebSocket RPC 架构）。
- 引入第三方 NuGet 包或 npm 包（零新增依赖）。

---

## 2. 三仓现状审计总览

| 模块 / 领域 | 仓库 | 核心文件与行号 | 现存问题 | 受影响既有测试 |
|-------------|------|----------------|----------|----------------|
| 协议与错误码 | `TinyWarsExternals` | `utils/ProtoGenerator/protoSrc/CommonProto.proto:4045, 4629-4660, 4768-4779, 4835-4865, 7635-7648`<br>`utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` | 无 `MsgUserLoginBySessionToken`；`MsgUserLogin.C` 无 `isPersistentSession`；登录/改密/转正 `.S` 无 `sessionToken`；`MsgUserRegister.S` 与 `MsgGmSetUserPassword.S` 回传密码；无 Session Token 错误码。 | `tests/ws-rpc-manager.test.mjs:569-592`（Push 监听跨仓对齐守卫） |
| 密码哈希与工具 | `TinyWarsGameServerCs` | `Twgs.Common/src/Users/Constants.cs:15-17`<br>`Twgs.Common/src/Users/Utils.cs:24-34, 75-97` | 仅校验 27 字符 `b64_sha1` 长度；无 PBKDF2 慢哈希与透明升级器；`silentToken` 密钥直接明文比对落盘 SHA-1。 | 新增 `PasswordHasherTests` |
| 用户表与会话存储 | `TinyWarsGameServerCs` | `Twgs.Common/src/Stores/StoreForUser.cs:47, 74-160, 289, 568-605`<br>`Twgs.Common/src/Stores/StoreManager.cs:30-61` | `User.password` 为 `VARCHAR(27)` 存不下 PHC 哈希；无 `UserSession` 表；无单列 `updatePassword`；种子用户硬编码 27 位 SHA-1 常量。 | 新增 `UserSessionStoreTests` |
| 连接会话映射 | `TinyWarsGameServerCs` | `Twgs.Common/src/Net/UserConnectionMap.cs:10-78`<br>`Twgs.Common/src/Net/INetService.cs:16-22`<br>`Twgs.MainServer/src/Net/NetService.cs:387, 595-622` | 仅维护 `connectionId <-> userId`，无法在主动登出时精确得知并吊销当前连接的 `sessionId`。 | `Twgs.MainServer.Tests/NetPreRpcFixesPhase2Tests.cs:200-201`<br>`Twgs.MainServer.Tests/WsRpcMigrationPhase2Tests.cs:221-222`<br>`Twgs.MainServer.Tests/TestInfrastructure/TestDoubles.cs` |
| 认证 Grain 与 Handlers | `TinyWarsGameServerCs` | `Twgs.Grains.Interfaces/src/Users/IGrainUser.cs:15-16, 78-80, 88`<br>`Twgs.Grains.Common/src/Users/GrainUser.cs:276-283, 656-832, 1023-1053`<br>`Twgs.MainServer/src/netMessageHandler/NmhPublics.cs:322-343`<br>`Twgs.Common/src/Net/NetRequestLimiter.cs:17-43`<br>`Twgs.MainServer/src/netMessageHandler/user/NmhUser{Login,SilentLogin,Register,CompleteAccount,SetPassword,ResetPasswordWithEmail,Logout}.cs`<br>`Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPassword.cs` | 无会话签发/校验/吊销；`isAutoRelogin == true` 跳过 `UserSelfInfo` 与 9 条推送；`exeUserResetPasswordWithEmail` 先比较密码后验验证码；`exeUserCompleteAccount` 广播给旧设备而非踢除旧设备；`IGrainUser.getPassword()` 暴露密码摘要。 | `Twgs.MainServer.Tests/WebSocketFramingAndLimitsTests.cs:62-72`；新增 `AuthFlowAndRevocationTests`、`ReconnectSyncTests` |
| 本地存储与 SHA-1 工具 | `TinyWarsClientInVite` | `src/localData/Storage.ts:30-33, 96-119`<br>`src/helpers/Sha1Generator.ts`<br>`src/internal.ts:399` | 明文写入 `KEY_PASSWORD`；遗留 `b64_sha1` 实现；无 `SavedSessionToken` / `SavedSessionAccount`。 | `tests/infra-batch1.test.mjs:547-644`<br>`tests/local-settings-store.test.mjs:339-342`<br>`tests/app-core-bootstrap.test.mjs:104` |
| 用户模型与代理 | `TinyWarsClientInVite` | `src/users/Model.ts:69, 209, 249-253, 527-585, 844-860`<br>`src/users/Proxy.ts:2, 18, 38-126, 257-266, 504-514`<br>`src/users/Constants.ts`<br>`src/lang/ErrorText.ts:27-130` | 内存保存 `_selfPassword`；暴露 `reqRawLogin`；各接口前端做 `b64_sha1`；监听已不再推送的 `MsgUserCompleteAccount`；无 `reqLoginBySessionToken` 与活跃会话字段；缺少 Session Token 错误文案。 | `tests/auth-user-store.test.mjs:431-433, 534-587, 866, 964`<br>`tests/domain-read-models-lifecycle.test.mjs:203, 418`<br>`tests/infra-batch1.test.mjs:193-210`<br>`tests/notifications-dispatcher.test.mjs`<br>`tests/timer-heartbeat.test.mjs:275` |
| 读模型注册与自动重连 | `TinyWarsClientInVite` | `src/appSessions/DomainReadModelRegistry.ts:5-109`<br>`src/appSessions/AppCore.ts:329-388, 405-412` | 83 个注册项（58 `public` / 25 `user`）断线仅 `abortPending()`，重连无 `handleReconnected()` 标脏；`AppCore` 重连仍读 `getPassword()` 分叉账密与 `silentToken`。 | `tests/domain-read-model-registry.test.mjs`<br>`tests/app-core-bootstrap.test.mjs:384-592, 896-935` |
| 5 个旧认证面板 | `TinyWarsClientInVite` | `src/users/views/UserLoginPanel.ts`<br>`src/users/views/UserRegisterPanel.ts`<br>`src/users/views/UserCompleteAccountPanel.ts`<br>`src/users/views/UserSetPasswordPanel.ts`<br>`src/users/views/UserSetPasswordWithEmailPanel.ts` | 全部直接读写 `LocalData_Storage.setPassword/getPassword`、`Users_Model.setSelfPassword`、自做校验并直调 `Users_Proxy`。 | 新增 `tests/auth-controller.test.mjs`、`tests/reconnect-sync.test.mjs` |

> **关键守卫提前预警**：`tests/ws-rpc-manager.test.mjs:569-592` 校验客户端 `addPushListeners` 注册文件数与精确消息总数（当前 `22` 文件 / `98` 条）。由于 `GrainUser.exeUserCompleteAccount` 改为单发 `reply` + `kickConnections`（不再推送 `MsgUserCompleteAccount`），移除 `Users_Proxy.init()` 中该 Push 监听后总数将变为 **`97`**，Phase 3 必须同步更新该守卫断言。

---

## 3. 协议与错误码改动（`TinyWarsExternals`）

### 3.1 `CommonProto.proto` 精确增量

文件：[CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto)（edition `2024`，严格保留既有字段号，绝不复用已删编号）。

1. **`MessageContainer`（L4045 之后）**：新增 tag `48`：
   ```protobuf
   MsgUserCompleteAccount             MsgUserCompleteAccount                          = 47;
   MsgUserLoginBySessionToken         MsgUserLoginBySessionToken                      = 48;
   ```
2. **`MsgUserLogin`（L4645–4659）**：
   - `C` 新增 `bool isPersistentSession = 4;`（`true` 为持久会话 30d/90d；`false` 或未传为临时会话 24h/7d）。
   - `S` 新增 `string sessionToken = 4;`、`uint32 sessionExpireTime = 5;`（Unix 秒，供前端记录绝对过期时间）。
3. **`MsgUserSetPassword`（L4768–4779）**：
   - `S` 新增 `string sessionToken = 2;`、`uint32 sessionExpireTime = 3;`（自助改密后为当前连接换发的新会话）。
4. **`MsgUserSilentLogin`（L4835–4849）**：
   - `S` 新增 `string sessionToken = 5;`、`uint32 sessionExpireTime = 6;`（临时会话，供 WS 断线自动重连）。
5. **`MsgUserCompleteAccount`（L4851–4865）**：
   - `S` 新增 `string sessionToken = 4;`、`uint32 sessionExpireTime = 5;`（游客转正后为当前连接换发的新会话）。
6. **新增 `MsgUserLoginBySessionToken`（紧随 `MsgUserCompleteAccount` L4865 之后）**：
   ```protobuf
   message MsgUserLoginBySessionToken {
       message C {
           string sessionToken  = 1;
           bool   isAutoRelogin = 2;
       }
       message S {
           int32             errorCode         = 1;
           User.UserSelfInfo userSelfInfo      = 2;
           bool              isAutoRelogin     = 3;
           uint32            sessionExpireTime = 4;
       }

       C c = 1;
       S s = 2;
   }
   ```
   > **注**：`MsgUserLoginBySessionToken.S` 不回传 `sessionToken`（因为不做每次重连轮换，客户端持有原 Token 即可），仅返回最新 `sessionExpireTime` 供前端更新状态。
7. **`MsgUserRegister.S`（L4638）与 `MsgGmSetUserPassword.S`（L7643）**：
   - **保留** `string password = 3;` proto 字段号避免线格式变更与生成代码破坏性抖动，但在注释中标注 deprecated；服务端不再赋值填充该字段，确保密码永不出现在服务端回包中。

### 3.2 `SrcServerErrorCode.ts` 与客户端 `ErrorText.ts`

1. 在 `../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` 末尾追加 **4** 个服务端错误码：
   - `ExeUserLoginBySessionToken_0000`：Token 格式非法或为空
   - `ExeUserLoginBySessionToken_0001`：当前连接已处于登录状态
   - `ExeUserLoginBySessionToken_0002`：Session Token 不存在、已过期或已吊销
   - `GrainUser_ExeUserLoginBySessionToken_0000`：该账号已被禁止登录（`!getCanLogin()`）
2. 在客户端 [ErrorText.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/ErrorText.ts) 补齐上述 4 个错误码的中英文文案（同时更新 `MsgUserLogin0003`、`ExeUserCompleteAccount_0002` 等密码校验文案保持与 `6..20 [0-9a-zA-Z_]` 规则一致）。

### 3.3 生成器执行顺序与避坑提示
依次在各自目录使用 `& $env:ComSpec /c publish.bat` 运行（**严禁手改任何生成产物**）：
1. `../TinyWarsExternals/utils/ProtoGenerator/` -> `publish.bat`（重新生成 `src/proto/schema/`、`src/networks/MessageCodes.ts`、`Twgs.Common/src/proto/accessors/`、`serverDependencies/CsharpDll/CommonProto.dll`）
2. `../TinyWarsExternals/utils/ErrorCodeGenerator/` -> `publish.bat`（重新生成 `ServerErrorCode.cs`、`ServerErrorCode.ts`、`ClientErrorCode.ts`）

> **坑点提醒**：`ProtoGenerator\publish.bat` 不会在中间步骤失败时中断且可能返回退出码 `0`。执行后必须核对完整输出与生成文件 diff（确认 `MessageCodes.MsgUserLoginBySessionToken = 48`、`CommonProto.dll` 时间戳已更新），并以客户端 `npm run check` 与服务端 `dotnet build` 作为最终确认。

---

## 4. 服务端详细设计（`TinyWarsGameServerCs`）

### 4.1 `PasswordHasher.cs` 与 `Twgs.Common/src/Users/Utils.cs`

新建 `Twgs.Common/src/Users/PasswordHasher.cs`，零第三方依赖，仅使用 `System.Security.Cryptography` 与 `System.Text`：

- **默认参数常量**：
  - `AlgorithmId = "pbkdf2-sha256"`
  - `LegacySha1AlgorithmId = "pbkdf2-sha256-legacysha1"`（仅用于 `StoreForUser.init()` 初始化内置 `AdminPassword`/`TesterPassword`/`GuestPassword` 种子行，避免在源码里写入明文种子密码）
  - `SaltBytes = 16`、`HashBytes = 32`、`DefaultIterations = 600_000`
  - 自描述 PHC 格式：
    - 标准：`$pbkdf2-sha256$i=600000$<base64Salt>$<base64Hash>`
    - 种子兼容：`$pbkdf2-sha256-legacysha1$i=600000$<base64Salt>$<base64Hash>`
  - 提供 `internal static int IterationsOverrideForTest` 或参数重载，避免单测跑 60 万次慢哈希拖慢 CI；生产默认恒为 `600_000`。
- **核心 API**：
  ```csharp
  public readonly record struct PasswordVerifyResult(bool IsValid, bool NeedsUpgrade);

  public static string hashPassword(string rawSecret, int iterations = DefaultIterations);
  public static string hashLegacySha1Digest(string legacyB64Sha1, int iterations = DefaultIterations);
  public static PasswordVerifyResult verifyPassword(string storedHash, string rawInput);
  public static string computeLegacyB64Sha1(string rawInput);
  ```
- **三格式验密与升级语义**：
  1. `$pbkdf2-sha256$i=<iter>$<salt>$<hash>`：直接对 `UTF8(rawInput)` 做 `Rfc2898DeriveBytes.Pbkdf2(..., HashAlgorithmName.SHA256, HashBytes)` 并以 `CryptographicOperations.FixedTimeEquals` 比对；若 `iter < DefaultIterations` 则 `NeedsUpgrade = true`。
  2. `$pbkdf2-sha256-legacysha1$i=<iter>$<salt>$<hash>`：先计算 `computeLegacyB64Sha1(rawInput)`，再对其 UTF-8 字节做 PBKDF2 核验；验密通过恒返 `NeedsUpgrade = true`（立即原地升级为标准 `$pbkdf2-sha256$`）。
  3. 存量 27 字符 `b64_sha1`（非 `$` 开头且 `storedHash.Length == 27`）：计算 `computeLegacyB64Sha1(rawInput)` 并用 `CryptographicOperations.FixedTimeEquals` 比对 UTF-8 字节；验密通过恒返 `NeedsUpgrade = true`。
  4. 其他格式一律返回 `PasswordVerifyResult(false, false)`。
- **`computeLegacyB64Sha1` 字节级一致性**：必须与原客户端 [Sha1Generator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Sha1Generator.ts#L26-L28) 完全一致：`Convert.ToBase64String(SHA1.HashData(Encoding.UTF8.GetBytes(rawInput))).TrimEnd('=')`（去掉末尾 `=` 填充，长度恒为 `27` 字符）。**Phase 2 必写跨语言黄金向量单测**（如空串、ASCII、中文/多字节 UTF-8）。
- **Orleans 调度器非阻塞**：所有 PBKDF2 计算封装在 `Task.Run(...)` 中执行（如 `hashPasswordAsync` / `verifyPasswordAsync`），避免高并发登录阻塞 Grain 单线程上下文或线程池饥饿。
- **更新 `Twgs.Common/src/Users/Utils.cs`**：
  - 移除旧 `checkIsPasswordValid`（原 27 位校验），拆分为：
    - `checkIsRawPasswordValid(string? str)`：写路径（注册/转正/改密/邮箱重置/GM 改密），要求 `str.Length is >= 6 and <= 20` 且仅含 `[0-9a-zA-Z_]`（复用 `[GeneratedRegex("[^0-9a-zA-Z_]")]`）。
    - `checkIsLoginPasswordInputValid(string? str)`：账密登录路径，放宽为 `str is not null && str.Length is >= 1 and <= 64`（防止历史边缘密码账号无法登录升级）。
  - 游客密钥校验 `checkIsSilentSecretValid(string? str)`：长度 `27` 位 Base64（与 `generateSilentUserPassword()` 对齐），并新增 `tryParseSilentLoginToken` 校验 `$account:secret`（保持对既有游客 `silentToken` 100% 兼容）。
  - 新增 `SessionTokenHelper`（放在 `Utils.cs` 或 `PasswordHasher.cs`）：
    - `generateSessionToken()`：`RandomNumberGenerator.GetBytes(32)` 转无填充 Base64Url（43 字符）；
    - `computeSessionTokenHash(string token)`：`SHA256.HashData(Encoding.UTF8.GetBytes(token))`（32 字节）；
    - `checkIsSessionTokenFormatValid(string? token)`：非空且长度 `== 43` 且仅含 Base64Url 字符。

### 4.2 MySQL Schema 升级与 `StoreForUserSession.cs`

1. **`StoreForUser.cs` 改造**（[StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs)）：
   - `CREATE TABLE IF NOT EXISTS User` 中将 `password` 列改为 `VARCHAR(255) NOT NULL`（L47）。
   - 在 `StoreForUser.init()` 建表后新增幂等扩容方法 `ensurePasswordColumnCapacityAsync()`：查询 `INFORMATION_SCHEMA.COLUMNS`（`TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'User' AND COLUMN_NAME = 'password'`），若 `CHARACTER_MAXIMUM_LENGTH < 255`，执行：
     ```sql
     ALTER TABLE User MODIFY COLUMN password VARCHAR(255) NOT NULL;
     ```
   - 种子用户创建（`SYSTEM`、`RootAdminAccount`、`babytest1..4`、`dummy_00..99`、`GUEST_*`）统一使用 `PasswordHasher.hashLegacySha1Digest(Constants.Common.*Password)`（不再直接写裸 SHA-1）。
   - 新增单列更新方法 `updatePassword(int userId, string passwordHash)`，避免每次透明升级密码覆盖其他用户字段。
   - `completeSilentAccount(int userId, string account, string passwordHash, string nickname)` 接收已 PBKDF2 哈希的 `passwordHash`。
   - `addSilentUser(string silentAccount, string silentPasswordHash)` 接收已 PBKDF2 哈希的 `silentPasswordHash`（明文 `silentSecret` 仅在 `NmhUserSilentLogin` 打包 `silentToken` 回给客户端一次，服务端绝不落盘明文密钥）。

2. **新建 `Twgs.Common/src/Stores/StoreForUserSession.cs`**（在 `StoreManager._initStores()` 中注册）：
   ```sql
   CREATE TABLE IF NOT EXISTS UserSession (
       sessionId         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
       userId            INT             NOT NULL,
       tokenHash         BINARY(32)      NOT NULL,
       isPersistent      TINYINT(1)      NOT NULL,
       createdTime       INT UNSIGNED    NOT NULL,
       lastUsedTime      INT UNSIGNED    NOT NULL,
       idleExpireTime    INT UNSIGNED    NOT NULL,
       absExpireTime     INT UNSIGNED    NOT NULL,
       PRIMARY KEY (sessionId),
       UNIQUE KEY uk_tokenHash (tokenHash),
       KEY idx_userId_lastUsed (userId, lastUsedTime),
       KEY idx_idleExpire (idleExpireTime),
       KEY idx_absExpire (absExpireTime)
   );
   ```
   - **TTL 与容量常量**：
     - 持久会话（`isPersistent = true`）：`PersistentIdleTtlSeconds = 30 * 86400`（30 天），`PersistentAbsTtlSeconds = 90 * 86400`（90 天）。
     - 临时会话（`isPersistent = false`，含游客重连会话）：`TempIdleTtlSeconds = 86400`（24 小时），`TempAbsTtlSeconds = 7 * 86400`（7 天）。
     - 写节流阈值：`SlideTouchThrottleSeconds = 300`（距离上次更新 `>= 300s` 才写 DB 续期，降低高频重连写压力）。
     - 每账号最大活跃会话数：`MaxSessionsPerUser = 10`。
   - **核心静态方法**：
     - `createSessionAsync(int userId, bool isPersistent, uint nowTimestamp)`：先按 `absExpireTime <= now OR idleExpireTime <= now` 清理该用户过期记录；再插入新会话（`tokenHash = SHA256(token)`，`idleExpireTime = min(now + idleTtl, absExpireTime)`）；若该用户活跃会话数 `> MaxSessionsPerUser`，按 `lastUsedTime ASC, sessionId ASC` 删除多余最旧记录（LRU 淘汰）；返回 `(long sessionId, string plainToken, uint effectiveExpireTime)`。
     - `validateAndTouchSessionAsync(string plainToken, uint nowTimestamp)`：按 `tokenHash` 查询；若不存在或 `now >= idleExpireTime` 或 `now >= absExpireTime` 则删除（若存在）并返回 `null`；若 `now - lastUsedTime >= SlideTouchThrottleSeconds`，更新 `lastUsedTime = now` 与 `idleExpireTime = min(now + idleTtl, absExpireTime)`；返回 `(long sessionId, int userId, bool isPersistent, uint effectiveExpireTime)`。
     - `revokeSessionByIdAsync(long sessionId)`：单条删除（主动登出）。
     - `revokeAllSessionsForUserAsync(int userId)`：按 `userId` 全量删除（改密、游客转正、邮箱重置、GM 改密）。
     - `deleteExpiredSessionsAsync(uint nowTimestamp)`：批量清理全局过期行（可选：挂载轻量定时清理或由 `NetService`/独立低频 HostedService 每日执行，避免空表膨胀）。
   - **单测支持**：`StoreForUserSession` 或认证逻辑通过可替换接口 `IUserSessionStore`（或 `Twgs.Common` 静态委托/轻量接口）允许无 MySQL 的 `Twgs.MainServer.Tests` 注入内存替身测试完整流程；真实 SQL 与索引约束由带 MySQL 的集成测试 / 本地 E2E 验证。

### 4.3 `UserConnectionMap` / `INetService` / `NetService` 会话绑定

修改：[UserConnectionMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/UserConnectionMap.cs)、[INetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/INetService.cs)、[NetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs)

1. `UserConnectionMap` 新增同锁字段 `private readonly Dictionary<ConnectionIdType, long> _connectionToSessionId = [];`：
   - 新增重载 `tryAddAndEvictOldest(connectionId, userId, maxConnectionsPerUser, long? sessionId, out evictedConnectionIds)`；同步在移除/淘汰旧连接时从 `_connectionToSessionId` 删除。
   - 新增 `setSessionId(ConnectionIdType connectionId, long? sessionId)`（供自助改密/游客转正换发新 `sessionId` 后原地更新当前连接绑定）。
   - 新增 `getSessionId(ConnectionIdType connectionId) -> long?`。
   - 新增重载 `removeByConnectionId(connectionId, out endedSessionStartTimestamp, out sessionId)`。
   - **保留原有无 `sessionId` 的重载方法签名**（内部转发 `sessionId: null`），避免无谓改动 15+ 处现有 `Twgs.MainServer.Tests` 调用点。
2. `INetService` 同步增加：
   - `public AddUserConnectionResult tryAddUserConnection(ConnectionIdType connectionId, int userId, long? sessionId, out ConnectionIdType[] evictedConnectionIds, out uint? endedSessionStartTimestamp);`
   - `public void setConnectionSessionId(ConnectionIdType connectionId, long? sessionId);`
   - `public long? getSessionId(ConnectionIdType connectionId);`
   - `public int? deleteFromUserConnection(ConnectionIdType connectionId, out uint? endedSessionStartTimestamp, out long? sessionId);`
   - 更新 `Twgs.MainServer.Tests/NetPreRpcFixesPhase2Tests.cs`、`Twgs.MainServer.Tests/WsRpcMigrationPhase2Tests.cs` 中的假 `INetService` 实现以通过编译。
   - **注意**：`NetService.cs:377` 断连清理时**不吊销** DB 中的 `UserSession`（断线不是登出，否则无法自动重连或下次快速登录）。

### 4.4 `IGrainUser` / `GrainUser` / 9 个 Auth Handler 精确流程

#### 时序总览

```mermaid
sequenceDiagram
    participant C as "Client (AuthController)"
    participant N as "Kestrel NetService / Nmh*"
    participant S as "MySQL (User / UserSession)"
    participant G as "GrainUser"

    Note over C,G: 1. 账密登录（含存量 SHA-1 / legacysha1 透明升级）
    C->>N: MsgUserLogin { account, rawPassword, isPersistentSession }
    N->>S: getUserIdByAccount(account)
    N->>G: exeUserLogin(connId, reqId, rawPassword, isPersistent, isAutoRelogin)
    G->>G: Task.Run(() => PasswordHasher.verifyPassword)
    alt NeedsUpgrade == true
        G->>G: Task.Run(() => PasswordHasher.hashPassword)
        G->>S: StoreForUser.updatePassword(userId, newPhcHash)
    end
    G->>S: createSessionAsync(userId, isPersistent) -> sessionId, token, expireTime
    G->>N: tryAddUserConnection(connId, userId, sessionId)
    G-->>C: reply MsgUserLogin.S { userSelfInfo, sessionToken, sessionExpireTime }
    G-->>C: push 9 条轻量登录数据 (requestId = 0)

    Note over C,G: 2. 断线自动重连 / 登录页快速登录（单轨 Token 入口）
    C->>N: MsgUserLoginBySessionToken { sessionToken, isAutoRelogin }
    N->>S: validateAndTouchSessionAsync(sessionToken)
    alt 无效 / 过期 / 已吊销
        N-->>C: reply Error (ExeUserLoginBySessionToken_0002)
    else 有效
        N->>G: exeUserLoginBySessionToken(connId, reqId, sessionId, expireTime, isAutoRelogin)
        G->>N: tryAddUserConnection(connId, userId, sessionId)
        G-->>C: reply MsgUserLoginBySessionToken.S { userSelfInfo, isAutoRelogin, sessionExpireTime }
        G-->>C: push 9 条轻量登录数据（isAutoRelogin=true 同样下发，仅跳过 LoginCount++）
    end
```

#### 逐接口行为契约

| 接口 / Handler | 主要改动 | 会话与踢线行为 |
|----------------|----------|----------------|
| `NmhUserLogin` + `GrainUser.exeUserLogin` | 改用 `checkIsLoginPasswordInputValid(rawPassword)`；`verifyPasswordAsync` 校验；`NeedsUpgrade` 时异步升级 `this._password` 并调用 `StoreForUser.updatePassword`；下发 `UserSelfInfo` 与 9 条登录推送（**无论 `isAutoRelogin` 真假**，仅 `!isAutoRelogin` 时递增 `LoginCount`）。 | 新建 `UserSession`（按 `isPersistentSession` 分级 TTL）并绑定 `sessionId` 到当前连接；返回 `sessionToken` + `sessionExpireTime`。*(注：`tryAddUserConnection` 失败或连接已关闭时，立即回收刚创建的 `sessionId`，防孤儿会话。)* |
| `NmhUserLoginBySessionToken` + `GrainUser.exeUserLoginBySessionToken`（新增） | 在 `NmhPublics.cs` 与 `NetRequestLimiter.cs` 注册 `NrlUserLoginBySessionToken(48, 5, 2)`（比账密登录更宽容，支持多标签页并发重连）；先检查连接未登录 -> 校验 43 位 Base64Url 格式 -> `validateAndTouchSessionAsync` -> 交 `GrainUser` 校验 `getCanLogin()` 并绑连接。 | 复用现有 `sessionId`（不轮换）；返回 `UserSelfInfo` + `isAutoRelogin` + `sessionExpireTime`；**同样下发全部 9 条轻量登录推送**（仅 `!isAutoRelogin` 时递增 `LoginCount`）。 |
| `NmhUserSilentLogin` + `GrainUser.exeUserSilentLogin` | 老游客首次登录若 `NeedsUpgrade`，透明把 `User.password` 升级为标准 `$pbkdf2-sha256$`；新游客生成随机 `silentSecret`，用 `hashPasswordAsync` 存库，打包 `silentToken` 返回一次。 | 额外创建**临时** `UserSession`（`isPersistent = false`，24h/7d）并绑定到当前连接，返回 `sessionToken` + `sessionExpireTime` 供断线自动重连；同样统一补发 9 条登录推送。 |
| `NmhUserRegister` | 改用 `checkIsRawPasswordValid`；调用 `hashPasswordAsync` 后再 `StoreForUser.addUser`。 | `MsgUserRegister.S` **不再填充 `data.Password`**。 |
| `NmhUserLogout` | 使用 `deleteFromUserConnection(connectionId, out endedStart, out sessionId)`。 | 若 `sessionId != null`，调用 `revokeSessionByIdAsync(sessionId)` **仅吊销当前会话，不踢其他设备**；继续执行原有 `updateOnLogout`。 |
| `NmhUserSetPassword` + `GrainUser.verifyPasswordAsync` / `setPassword` | **移除 `IGrainUser.getPassword()`**（绝不跨 Grain 传输哈希或让 Handler 比对哈希），新增 `Task<PasswordVerifyResult> verifyPasswordAsync(string rawPassword)` 与 `Task setPassword(string rawPassword)`（内部做 `hashPasswordAsync` + `updatePassword`）。`NmhUserSetPassword` 用 `checkIsRawPasswordValid` 校验新密码、`checkIsLoginPasswordInputValid` 校验旧密码；注意允许旧密码透明比对。 | 调用 `revokeAllSessionsForUserAsync(userId)` -> 为当前连接 `createSessionAsync(userId, isPersistent)`（沿用旧会话的 `isPersistent`，取不到时默认 `false`）-> `setConnectionSessionId(connId, newSessionId)` -> 返回 `MsgUserSetPassword.S { sessionToken, sessionExpireTime }` -> `kickConnections(connectionId, SelfRequest)` 踢出其他连接。 |
| `NmhUserCompleteAccount` + `GrainUser.exeUserCompleteAccount` | 改用 `checkIsRawPasswordValid`；`hashPasswordAsync` 后调用 `completeSilentAccount`。 | 调用 `revokeAllSessionsForUserAsync(userId)` -> 为当前连接创建新的持久会话（`isPersistent = true`，便于刚转正玩家保持登录）-> `setConnectionSessionId(connId, newSessionId)` -> **改为单发 `reply`** 返回 `{ account, nickname, sessionToken, sessionExpireTime }` -> `kickConnections(connectionId, SelfRequest)` 踢出其他旧连接（旧游客 `silentToken` 因 `User.password` 与 `User.account` 已变更自动失效）。 |
| `NmhUserResetPasswordWithEmail` + `GrainUser.exeUserResetPasswordWithEmail` | 改用 `checkIsRawPasswordValid`；**修复安全漏洞**：在 `GrainUser` 中改为**先校验验证码非空且匹配与未过期，通过后再更新密码**（彻底移除前置 `if (this._password != newPassword)` 探测分支）。 | `revokeAllSessionsForUserAsync(userId)` -> 单发 `reply` -> `kickConnections(null, SelfRequest)` **全端踢下线**。 |
| `NmhGmSetUserPassword` | 改用 `checkIsRawPasswordValid`；调用 `setPassword(rawPassword)`。 | `revokeAllSessionsForUserAsync(targetUserId)` -> `MsgGmSetUserPassword.S` **不再填充 `data.Password`** -> `kickConnections(null, SelfRequest)` **全端踢下线**（即使管理员修改自己密码也同样强制重登）。 |

> **重构细节提示**：把 `GrainUser` 内“发送 9 条轻量登录推送”提取为私有辅助方法 `_pushLoginBootstrapData(ConnectionIdType connectionId, int userId)`，供 `exeUserLogin`、`exeUserLoginBySessionToken`、`exeUserSilentLogin` 三处复用，消除重复代码。同时**抽离 `if (!isAutoRelogin)` 到只包裹 `updateOnLogin` 内的 `++this._loginCount`**。

---

## 5. 客户端详细设计（`TinyWarsClientInVite`）

### 5.1 `LocalData_Storage` 清理与 `Helpers_Sha1Generator` 删除

1. **[Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts)**：
   - **删除**：`KEY_PASSWORD`（保留字面量常量 `_LEGACY_KEY_PASSWORD = "Password"` 仅用于启动清理）、`setPassword`、`getPassword`、`KEY_REMEMBER_PASSWORD`、`setIsRememberPassword`、`getIsRememberPassword`（替换为语义更准确的会话记忆偏好）。
   - **新增**：
     - `KEY_SAVED_SESSION_TOKEN = "SavedSessionToken"`：`getSavedSessionToken()` / `setSavedSessionToken(token)` / `clearSavedSessionToken()`
     - `KEY_SAVED_SESSION_ACCOUNT = "SavedSessionAccount"`：`getSavedSessionAccount()` / `setSavedSessionAccount(account)` / `clearSavedSessionAccount()`
     - `KEY_REMEMBER_SESSION = "RememberSession"`：`getIsRememberSession()` / `setIsRememberSession(remember)`（默认 `true`，对齐原有 `getIsRememberPassword` 默认勾选习惯）。
   - **启动清理遗留明文密码**：在 `LocalData_Storage.init()`（或新增 `purgeLegacyPassword()` 并在 `AppCore.bootstrap()` 的 `LocalData_Storage.init()` 后调用）执行 `deleteValue("Password")` 与 `deleteValue("RememberPassword")`，确保所有老玩家升级后本地明文密码立即清除。
   - 保留 `SilentLoginToken`（`getSilentLoginToken` / `setSilentLoginToken` / `clearSilentLoginToken`），供游客账号入口使用。
2. **删除 `src/helpers/Sha1Generator.ts`**，并移除 `src/internal.ts:399` 的 `export * as Helpers_Sha1Generator ...` 导出。

### 5.2 `Users_Model` 与 `Users_Proxy`

1. **[Users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts)**：
   - **删除**：`_selfPassword`、`getSelfPassword()`、`setSelfPassword()`。
   - **新增内存级活跃会话状态**（断线不清空，仅主动登出/失效/被踢时清空）：
     - `_activeSessionToken: string | null = null`
     - `_activeSessionExpireTime: number | null = null`
     - `_activeSessionIsPersistent = false`
     - `setActiveSession(token, expireTime, isPersistent)` / `clearActiveSession()` / `getActiveSessionToken()` / `getActiveSessionExpireTime()` / `getActiveSessionIsPersistent()`
     - **关键**：`_onNotifyNetworkDisconnected()` 只把 `_isLoggedIn = false` 并同步 `AuthUserStore`，**绝不清空 `_activeSessionToken`**，以供 `AppCore` 断线重连使用；`updateOnMsgUserLogout()` 中必须清空 `_activeSessionToken`。
   - 统一登录成功处理：新增 `updateOnMsgUserLoginBySessionToken(data)`（复用 `_applyLoginSuccessCommon(userSelfInfo)`），与 `updateOnMsgUserLogin` / `updateOnMsgUserSilentLogin` 共用同一份 `AuthUserStore` 投影、标题更新、拉取聊天与观战请求逻辑（**注意**：`isAutoRelogin == true` 时保留既有拉取或在重连同步中统一管理，避免重复双发）。
   - `updateOnMsgUserSetPassword` / `updateOnMsgUserCompleteAccount` 接收到新 `sessionToken` 时更新内存活跃会话，且若当前会话为 `isPersistent`（或转正新签发持久会话）同步写入 `LocalData_Storage.setSavedSessionToken` + `setSavedSessionAccount`（仅当 `getIsRememberSession()` 为 `true`）。
   - 扩展 `updateOnMsgUserLogout()`：清空 `_isLoggedIn`、`_selfInfo`、`_selfAccount`、`_selfSilentLoginToken`、`_activeSession*`（注意：**游客 `LocalData_Storage.SilentLoginToken` 不删**；正式账号主动登出时 `AuthController.logout()` 负责清理 `LocalData_Storage.SavedSessionToken`）。

2. **[Users/Proxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Proxy.ts)**：
   - 移除 `Helpers_Sha1Generator` 导入与全部 `b64_sha1(...)` 调用，所有密码字段直传原始密码。
   - **删除 `reqRawLogin`**。
   - **`init()` 移除 `MsgUserCompleteAccount` Push 监听**（服务端已改为单发 `reply` + 踢旧连接）。
   - `reqLogin(account, rawPassword, isPersistentSession, isAutoRelogin = false)`：传入 `isPersistentSession`；成功时保存活跃会话并派发 `MsgUserLogin`。
   - **新增 `reqLoginBySessionToken(sessionToken, isAutoRelogin, options?: { silentErrorToast?: boolean })`**：
     - 发起 `MsgUserLoginBySessionToken`；
     - 成功时调用 `Users_Model.updateOnMsgUserLoginBySessionToken(res.data)`，并**兼容旧面板**派发 `Notifications_Dispatcher.dispatch("MsgUserLogin", { msg : compatibleLoginMsg })`（或直接让旧 `UserLoginPanel` 订阅 `AuthController` / 统一 `MsgUserLogin` 通知；采用派发 `MsgUserLogin` 可保证 `AppCore` 与任何既有监听器零遗漏）；
     - 失败时若 `res.reason === "serverError"` 且 `res.data != null` 派发 `MsgUserLoginFailed`（兼容 `AppCore`）。
   - `reqUserSilentLogin`、`reqUserSetPassword`、`reqUserCompleteAccount` 成功时同步提取新 `sessionToken` / `sessionExpireTime` 更新 `Users_Model`（及必要时更新 `LocalData_Storage`）。
   - `reqUserRegister` 成功时不再依赖 `res.data.getPassword()`。

### 5.3 新增无头 `AppSessions_AuthController`（`src/appSessions/AuthController.ts`）

在 `src/internal.ts` 中导出 `export * as AppSessions_AuthController from "./appSessions/AuthController.ts";`（位于 `Users_Utils` 之后，避免模块顶层 TDZ；因位于 `src/appSessions/` 前缀下，会被 [infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) 自动纳入零 Egret / 零 UI 边界检查）。

- **对外只读状态 `ExternalStore`**：
  ```ts
  export type AuthFlowPhase =
      | "idle"
      | "submitting"
      | "reconnecting"
      | "authenticated";

  export type AuthControllerSnapshot = Readonly<{
      phase               : AuthFlowPhase;
      rememberSession     : boolean;
      hasSavedSession     : boolean;
      savedAccount        : string | null;
      lastErrorCode       : number | null;
      revision            : number;
  }>;
  ```
- **失效 Token 错误码判定常量**（命中即清理本地保存的 Session 并回落登录页）：
  - `Utils_ServerErrorCode.ServerErrorCode.ExeUserLoginBySessionToken_0000`
  - `Utils_ServerErrorCode.ServerErrorCode.ExeUserLoginBySessionToken_0002`
  - `Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserLoginBySessionToken_0000`
- **完整公开方法契约**：
  - `init(): void` / `getSnapshot()` / `subscribe(listener)` / `resetForTest()`
  - `setRememberSession(remember: boolean): void`：更新 `LocalData_Storage.setIsRememberSession(remember)`；若 `remember === false`，立即调用 `clearSavedSession()` 删除持久化 Token。
  - `clearSavedSession(): void`：清除 `LocalData_Storage` 中的 `SavedSessionToken` 与 `SavedSessionAccount` 并刷新快照。
  - `loginWithPassword(account: string, rawPassword: string, rememberSession?: boolean)`：
    - 校验账号与非空登录密码；调用 `Helpers_NoSleep.enable()`；
    - 调用 `Users_Proxy.reqLogin(account, rawPassword, effectiveRemember, false)`；
    - 成功时记录 `LocalData_Storage.setAccount(account)`；若 `effectiveRemember` 为 `true` 则持久化 `SavedSessionToken` + `SavedSessionAccount`，否则清除旧 `SavedSessionToken`。
  - `loginWithSavedSession()`：
    - 读取 `SavedSessionToken`；调用 `Helpers_NoSleep.enable()`；
    - 调用 `Users_Proxy.reqLoginBySessionToken(token, false)`；
    - 若失败原因命中失效 Token 错误码集合，自动 `clearSavedSession()` 并更新快照（用户无需手动清除即可改输密码重登）。
  - `loginAsGuest()`：
    - 调用 `Helpers_NoSleep.enable()`；读取 `LocalData_Storage.getSilentLoginToken()` 并调 `Users_Proxy.reqUserSilentLogin(silentToken, false)`；
    - **绝不覆盖或删除正式账号的 `SavedSessionToken` / `SavedSessionAccount`**；
    - 临时 `SessionToken` 仅存 `Users_Model` 内存，用于本会话断线自动重连。
  - `registerAndLogin(account: string, rawPassword: string, confirmPassword: string, nickname: string)`：
    - 统一表单校验（账号格式 / 禁 `guest_` / 密码格式 / 两次一致 / 昵称格式 / 禁 `guest_`）；
    - 调用 `reqUserRegister` 成功后直接以内存中的 `rawPassword` 串联调用 `loginWithPassword(account, rawPassword, getSnapshot().rememberSession)`（不依赖服务端回传密码）。
  - `completeAccount(account: string, rawPassword: string, confirmPassword: string, nickname: string)`：
    - 统一表单校验；调用 `reqUserCompleteAccount`；成功后更新内存活跃会话，并若 `rememberSession` 为 `true` 则持久化新 `SavedSessionToken` + `SavedSessionAccount`。
  - `changePassword(oldPassword: string, newPassword: string, confirmPassword: string)`：
    - 统一表单校验；调用 `reqUserSetPassword`；成功后更新活跃会话，若旧会话是持久的且 `rememberSession` 为 `true`，覆盖更新本地 `SavedSessionToken`。
  - `requestPasswordResetCode(account: string)` / `resetPasswordWithEmail(code: string, account: string, newPassword: string, confirmPassword: string)`：
    - 统一表单校验；重置成功后调用 `clearSavedSession()`（服务端已全端吊销会话）。
  - `logout()`：
    - 调用 `Users_Proxy.reqLogout()`；无论回包结果（只要非重入冲突），清理当前活跃会话与 `SavedSessionToken`（**保留游客 `SilentLoginToken`**）并重置回登录态。
  - `attemptAutoRelogin(): Promise<"succeeded" | "skipped" | "invalidToken" | "transientFailure">`：
    - 由 `AppCore._onNotifyNetworkConnected()` 唯一调用；
    - 含防重入标志 `_isAutoRelogging`（并发连上触发时直接返回 `"skipped"`）；
    - 读取 `Users_Model.getActiveSessionToken()`，无 Token 返回 `"skipped"`；
    - 调用 `Users_Proxy.reqLoginBySessionToken(token, true, { silentErrorToast : true })`；
    - 命中失效 Token 错误码 -> `clearSavedSession()` + `Users_Model.clearActiveSession()`，返回 `"invalidToken"`；
    - 超时/断连/限流/5xx -> 保留活跃会话不踢人，返回 `"transientFailure"`。

#### 5 个旧认证面板零 `.exml` 改动接线说明

| 旧面板 | 改动要点 |
|--------|----------|
| [UserLoginPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserLoginPanel.ts) | 去掉所有 `setPassword`/`getPassword`/`setSelfPassword`/`reqLogin`/`reqUserSilentLogin` 直调，改为调用 `AuthController`。初始化时：若 `hasSavedSession` 为 `true`，预填 `savedAccount`、**密码框留空**、勾选框同步 `rememberSession`；否则预填 `LocalData_Storage.getAccount()`。点“登录”时：若 `hasSavedSession && account === savedAccount && password.length === 0`，直接走 `loginWithSavedSession()`；否则走 `loginWithPassword(account, password)`。取消勾选“记住”调用 `setRememberSession(false)`（立即清除本地保存的 Token）。*(零 `.exml` 改动，不改按钮文案与布局。)* |
| [UserRegisterPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserRegisterPanel.ts) | 改为调用 `AuthController.registerAndLogin(...)`，删除 `LocalData_Storage.setPassword`、`Users_Model.setSelfPassword` 与 `_onMsgUserRegister` 中读取 `data.getPassword()` 的逻辑。 |
| [UserCompleteAccountPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserCompleteAccountPanel.ts) | 改为调用 `AuthController.completeAccount(...)`，删除明文密码存储与直调。 |
| [UserSetPasswordPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserSetPasswordPanel.ts) | 改为调用 `AuthController.changePassword(...)`，删除明文密码存储与直调。 |
| [UserSetPasswordWithEmailPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserSetPasswordWithEmailPanel.ts) | 改为调用 `AuthController.requestPasswordResetCode(...)` / `resetPasswordWithEmail(...)`，重置成功后自动清本地失效会话。 |

### 5.4 `DomainReadModelRegistry` 与 `AppCore` 断线重连同步

#### 1) `DomainReadModelRegistry.ts` 扩展（[DomainReadModelRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/DomainReadModelRegistry.ts)）

- 新增类型：
  ```ts
  export type ReconnectPolicy = "invalidate" | "none";
  ```
- `DomainReadModelLifecycleEntry` 新增可选字段 `readonly onReconnected?: () => void;`（默认 no-op，零破坏既有测试）。
- `registerReadResource(id, scope, controller, options?: { readonly reconnectPolicy?: ReconnectPolicy })`：
  - 当 `reconnectPolicy === "invalidate"` 时，`onReconnected` 调用 `controller.resource.invalidateAll({ clearData : false, refetch : false })`——**保留旧快照不白屏、不闪屏，仅标记 `isStale = true`**，等 UI 订阅读取或路由触发时无感 SWR 刷新。
  - 当 `reconnectPolicy === "none"`（默认）时，重连不标脏（保护静态/版本化/推送驱动资源，避免重连风暴）。
- 新增导出：`handleReconnected(): void`，按既有 `_runAll("handleReconnected", ...)` 异常隔离模式遍历全部注册项。

#### 2) 全库 83 个已注册读模型 / Store 完整分类表

已核实 `src/` 下共 **83** 个 `AppSessions_DomainReadModelRegistry.register*` 注册项（`public`: 58，`user`: 25）：

- **`reconnectPolicy: "invalidate"`（共 31 项易变内存读模型，断线重连时仅标脏保留 SWR 旧数据）**：
  - **房间与匹配（20 项）**：
    - `McrModel`（3）：`JoinableRoomIdArrayResource`、`JoinedRoomIdArrayResource`、`RoomPlayerInfoResource`（注：`RoomStaticInfoResource` 为静态不可变 -> `"none"`）
    - `CcrModel`（3）：`JoinableRoomIdArrayResource`、`JoinedRoomIdArrayResource`、`RoomPlayerInfoResource`
    - `MfrModel`（3）：`JoinableRoomIdArrayResource`、`JoinedRoomIdArrayResource`、`RoomPlayerInfoResource`
    - `MmrModel`（2）：`JoinedRoomIdArrayResource`、`RoomInfoResource`
    - `MrrModel`（2）：`JoinedRoomIdArrayResource`、`RoomInfoResource`
    - `AutoTourneys_Rooms_Provider`（2）：`JoinedRoomIdArrayResource`、`RoomInfoResource`
    - `AutoTourneys_Mains_Provider`（5）：`RegistrationInfoResource`、`PhaseInfoResource`、`TourneyInfoResource`、`FullBracketInfoResource`、`UserArrayResource`（`GlobalSettingsResource`、`FullMapInfoResource` 为低频/静态 -> `"none"`）
  - **战局列表、进度与观战（5 项）**：
    - `MpwModel`（3）：`JoinedMpwIdArrayResource`、`WarTimestampResource`、`WarProgressInfoResource`
    - `WwModel`（2）：`WatchIncomingInfoResource`、`WatchOutgoingInfoResource`
  - **用户在线态、审图与榜单（6 项）**：
    - `Users_Model`（1）：`UserOnlineStateResource`
    - `NormalMap_Model_NormalMapModel`（1）：`ReviewingMapsResource`
    - `Leaderboard_Model_LeaderboardModel`（4）：`SpmOverallTopDataArrayResource`、`SpmOverallRankInfoResource`、`MrwStdRankIndexResource`、`MrwFogRankIndexResource`

- **`reconnectPolicy: "none"`（其余 52 项：静态资源、IDB 版本校验资源、推送全量覆盖 Store）**：
  - `GameConfigs_Provider`（2）：`LatestVersionResource`、`GameConfigResource`（静态 `.bin` 配置）
  - `Common_Model_CommonModel`（1）：`CoStatisticsResource`
  - `Broadcasts_Store`（1）& `Broadcasts_Provider.MessageDataResource`（1）：重连由服务端 9 条登录推送全量覆盖
  - `Mail_Model_MailStore`（1）：重连由服务端 9 条登录推送全量覆盖
  - `Chat_Store`（1）：登录/重连时由 `Users_Model` 触发 `Chat_Gateway.reqGetAllMessages()` 覆盖
  - `ChangeLogs_Store`（1）
  - `NormalMap_Model_NormalMapModel`（5）：`MapTagResource`、`EnabledNormalMapIdSetResource`、`BriefDataVersionResource`、`BriefDataResource`、`RawDataResource`（版本化 + IDB 缓存）
  - `ReplayWar_Model_RwModel`（5）：`ReplaySelfRatingResource`、`ReplayIdSetResource`、`InfoVersionResource`、`ReplayInfoResource`、`ReplayDataResource`（不可变/版本化）
  - `SinglePlayerMode_Model_SpmModel`（4）：`AllSlotTimestampsResource`、`WarSaveSlotFullDataResource`、`RankDataResource`、`ReplayDataResource`（时间戳校验）
  - `MapEditor_Models_MeModel`（2）：`AllDataTimestampsResource`、`MapEditorDataResource`（时间戳校验）
  - `Mcr/Ccr/Mfr` 的 `RoomStaticInfoResource`（3）：不可变静态信息
  - `MpwModel`（4）：`WarSettingsResource`、`OngoingWarDataResource`、`HalfwayReplayDataResource`、`UnitStatisticsResource`（战局本身走 `reqMpwCommonSyncWar`）
  - `WwModel`（1）：`WatchWarDataResource`
  - `Users_Model`（2）：`UserPublicInfoResource`、`UserBriefInfoResource`（低频资料缓存）
  - `AutoTourneys_Mains_Provider`（2）：`GlobalSettingsResource`、`FullMapInfoResource`
  - `Campaigns_Mains_Provider`（6）、`Campaigns_Managements_Provider`（2）
  - `RogueLike_Mains_Provider`（6，含 `UserSaveResource`，已由 `recoverOnReconnect()` 专门负责）、`RogueLike_Managements_Provider`（2）

#### 3) `AppCore.ts` 单轨重连与按当前路由重拉热资源

修改 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)：
- `bootstrap()`：在 `LocalData_Storage.init()` 之后调用 `LocalData_Storage.purgeLegacyPassword()`（或置于 `LocalData_Storage.init()` 内）与 `AppSessions_AuthController.init()`。
- `_onNotifyNetworkConnected()`（L329–351）：彻底删除 `getSelfAccount()` / `getPassword()` / `getSelfSilentLoginToken()` 三路分叉，简化为：
  ```ts
  if ((_hasOnceWentToLobby) && (!Users_Model.getIsLoggedIn())) {
      void AppSessions_AuthController.attemptAutoRelogin().then(result => {
          if (result === "invalidToken") {
              _resetToLogin();
          }
      });
  }
  ```
- `_onMsgUserLogin()` / `_onMsgUserSilentLogin()`（仅当重登成功而非首次进大厅时触发）：
  1. 若存在当前 `mcwWar`：`MultiPlayerWar_Model_MpwProxy.reqMpwCommonSyncWar(mcwWar, Wars_Constants.SyncRequestTypeId.ReconnectionRequest)`；
  2. `void RogueLike_Mains_Provider.recoverOnReconnect()`；
  3. **`AppSessions_DomainReadModelRegistry.handleReconnected()`**（标脏全部 31 个易变读模型）；
  4. **`_refreshActiveRouteHotResources(AppSessions_NavigationStore.getCurrentRoute())`**，路由映射如下：

| `NavigationStore.currentRoute.type` | 立即重拉的热资源 |
|--------------------------------------|------------------|
| `MultiPlayerWar` | 已由 `reqMpwCommonSyncWar` 覆盖 |
| `MpwMyWarList` | `MultiPlayerWar_Model_MpwModel.JoinedMpwIdArrayResource.load(null, true)` |
| `McrRoomInfo` | `McrModel.RoomPlayerInfoResource.load(route.roomId, true)` |
| `CcrRoomInfo` | `CcrModel.RoomPlayerInfoResource.load(route.roomId, true)` |
| `MfrRoomInfo` | `MfrModel.RoomPlayerInfoResource.load(route.roomId, true)` |
| `WatchWarList` | `WwModel.WatchIncomingInfoResource.load(null, true)`、`WwModel.WatchOutgoingInfoResource.load(null, true)`、`WwProxy.reqMpwWatchGetOngoingWarIdArray()` |
| `SpmWarList` | `SpmModel.AllSlotTimestampsResource.load(null, true)` |
| `RlwCamp` / `SinglePlayerWar` | 若为 RogueLike 战局已由 `recoverOnReconnect()` 覆盖；常规单机无需额外远端刷新 |
| 其他路由（`Lobby`、`LobbyShell` 等） | 已由服务端 9 条登录推送 + `handleReconnected()` SWR 覆盖，不额外发突发请求 |

- **`_resetToLogin()` 清理边界**：
  - 主动登出（`AuthController.logout()`）与 Token 失效（`invalidToken` 分支）负责清理 `localStorage` 中的 `SavedSessionToken` + `SavedSessionAccount`（**保留游客 `SilentLoginToken`**）；
  - `_resetToLogin()` 本身仅清理 `Users_Model` 内存会话与活跃状态（`updateOnMsgUserLogout()`），不无条件删除 `localStorage` 中的 `SavedSessionToken`——例如被顶号（`LoginCollision`）时本机保存的会话仍可继续使用，而若是因为他端改密/邮箱重置被踢下线，旧 Token 在 DB 已被吊销，下次用户在登录页点击时会自动触发失效清理。

---

## 6. 分阶段实施清单（可直接按序执行）

### Phase 1：`TinyWarsExternals` 协议与错误码
1. 编辑 `CommonProto.proto`：`MessageContainer` 增加 tag `48`（`MsgUserLoginBySessionToken`）；扩展 `MsgUserLogin`、`MsgUserSetPassword`、`MsgUserSilentLogin`、`MsgUserCompleteAccount`；新增 `MsgUserLoginBySessionToken`；注释标注 `MsgUserRegister.S.password` 与 `MsgGmSetUserPassword.S.password` 停止填充。
2. 编辑 `SrcServerErrorCode.ts`：追加 4 个错误码（`ExeUserLoginBySessionToken_0000..0002`、`GrainUser_ExeUserLoginBySessionToken_0000`）。
3. 依次运行 `ProtoGenerator\publish.bat` 与 `ErrorCodeGenerator\publish.bat`，人工核对生成文件 diff 与 `CommonProto.dll`。

### Phase 2：`TinyWarsGameServerCs` 服务端改造
1. 新增 `Twgs.Common/src/Users/PasswordHasher.cs` 并更新 `Twgs.Common/src/Users/Utils.cs`（`checkIsRawPasswordValid`、`checkIsLoginPasswordInputValid`、`SessionTokenHelper`）。
2. 更新 `StoreForUser.cs`（`VARCHAR(255)` + 幂等 `ALTER TABLE` 扩容 + 种子账户 `hashLegacySha1Digest` + `updatePassword` + `addSilentUser`/`completeSilentAccount` 接收哈希）与新建 `StoreForUserSession.cs` 并在 `StoreManager._initStores()` 注册。
3. 扩展 `UserConnectionMap.cs`、`INetService.cs`、`NetService.cs` 维护 `connectionId -> sessionId`（保留旧重载签名兼容测试）；同步更新 `Twgs.MainServer.Tests` 中的 2 处假 `INetService` 实现。
4. 改造 `IGrainUser.cs`、`GrainUser.cs`（移除 `getPassword()`、新增 `verifyPasswordAsync` / `exeUserLoginBySessionToken`、提取 `_pushLoginBootstrapData` 使 `isAutoRelogin=true` 也下发 `UserSelfInfo` 与 9 条推送、修复 `exeUserResetPasswordWithEmail` 校验顺序、`exeUserCompleteAccount` 单发 `reply` + 踢旧连接）。
5. 改造 9 个 Handler（`NmhUserLogin`、`NmhUserSilentLogin`、`NmhUserLoginBySessionToken`[新建]、`NmhUserRegister`、`NmhUserLogout`、`NmhUserSetPassword`、`NmhUserCompleteAccount`、`NmhUserResetPasswordWithEmail`、`NmhGmSetUserPassword`），注册 `NmhPublics.cs` 与 `NetRequestLimiter.cs`（`NrlUserLoginBySessionToken(48, 5, 2)`）。
6. 编写并运行服务端单元测试与集成测试。

### Phase 3：`TinyWarsClientInVite` 客户端改造
1. 改造 `src/localData/Storage.ts`（删明文密码接口、加 `SavedSessionToken`/`SavedSessionAccount`/`RememberSession`、`purgeLegacyPassword()`），删除 `src/helpers/Sha1Generator.ts` 与 `src/internal.ts:399` 导出。
2. 补齐 `src/lang/ErrorText.ts` 的 4 个新错误码中英文文案及密码规则文案。
3. 改造 `src/users/Model.ts` 与 `src/users/Proxy.ts`（删 `_selfPassword` 与 `reqRawLogin`、直传原始密码、管理内存活跃会话、新增 `reqLoginBySessionToken`、移除 `MsgUserCompleteAccount` Push 监听）。
4. 新建 `src/appSessions/AuthController.ts` 并在 `src/internal.ts` 导出；接入全部 5 个旧认证面板（零 `.exml` 改动）。
5. 改造 `src/appSessions/DomainReadModelRegistry.ts`（`ReconnectPolicy` + `handleReconnected()`）、为全库 31 个易变读模型标注 `reconnectPolicy: "invalidate"`、改造 `src/appSessions/AppCore.ts`（单轨 `attemptAutoRelogin` + 按当前路由重拉热资源）。
6. 更新全部受影响既有测试（含 `tests/ws-rpc-manager.test.mjs` Push 数量 `98 -> 97`）并新增 Phase 0B 专项测试。

### Phase 4：三仓全量验证与本地真机联调
1. 分别运行客户端与服务端全量静态检查、构建与测试。
2. 启动本地 `Twgs.MainServer` + MySQL，执行 8 项端到端真机手测验收并记录结果。

---

## 7. 自动化测试矩阵与真机联调验收清单

### 7.1 服务端新增/更新测试（`Twgs.MainServer.Tests`）
1. **`PasswordHasherTests`**：
   - 标准 PBKDF2 哈希生成、正确密码通过、错误密码拒绝、低迭代数返回 `NeedsUpgrade = true`。
   - **跨语言黄金向量**：校验 `computeLegacyB64Sha1` 对空串、ASCII、中文/emoji UTF-8 与原 JS `b64_sha1` 字节级完全一致。
   - `$pbkdf2-sha256-legacysha1$` 种子格式与存量 27 位裸 `b64_sha1` 验密通过并返回 `NeedsUpgrade = true`。
2. **`UserSessionStoreTests`**：
   - 持久（30d/90d）与临时（24h/7d）分级 TTL 计算与绝对上限封顶。
   - 300s 滑动续期写节流验证。
   - 同用户创建超过 10 条会话按 `lastUsedTime` LRU 淘汰最旧会话。
   - 过期拒绝、单条吊销、全量吊销。
3. **`AuthFlowAndRevocationTests`**：
   - `MsgUserLogin` 成功发 Token 且存库格式已升级为 `$pbkdf2-sha256$`；`MsgUserRegister.S` 与 `MsgGmSetUserPassword.S` 不回传 `password`。
   - `MsgUserLogout` 仅吊销当前 `sessionId`，同账号其他设备会话仍有效。
   - `MsgUserSetPassword` 与 `MsgUserCompleteAccount` 吊销全部旧会话、当前连接换发新 Token 并保持在线、其他连接被踢。
   - `MsgUserResetPasswordWithEmail` **漏洞回归**：错误验证码或过期验证码时即使传入与旧密码相同的值也必须报验证码错误（不得透露密码是否匹配）；成功后全吊销全踢。
   - `MsgGmSetUserPassword` 全吊销全踢。
   - `MsgUserLoginBySessionToken` 无效/过期/被吊销返回 `ExeUserLoginBySessionToken_0002`。
4. **`ReconnectSyncTests`**：
   - `isAutoRelogin = true` 时（账密与 Token 登录两条路径）均返回完整 `UserSelfInfo` 与 9 条轻量推送，且不递增 `LoginCount`。
5. 回归既有测试（尤其 `WebSocketFramingAndLimitsTests.cs` 中 `MsgUserLogin` 超长账号用例保持通过）。

### 7.2 客户端新增/更新测试（`tests/`）
1. **新增 `tests/auth-controller.test.mjs`**：
   - 覆盖账密登录（勾选/不勾选记住）、空密码 + 同账号走 `loginWithSavedSession()`、改账号或填密码走账密登录、取消勾选立即清本地 Token、失效 Token 错误码静默清理并回落登录页、游客登录不覆盖正式账号本地 Token、注册后直接用内存密码登录、转正/改密更新活跃与持久化会话、邮箱重置密码清空本地会话、主动登出保留游客 `SilentLoginToken`、`attemptAutoRelogin` 防重入与瞬时错误不踢人。
2. **新增 `tests/reconnect-sync.test.mjs`**：
   - 覆盖 `DomainReadModelRegistry.handleReconnected()` 仅将 `invalidate` 策略项标脏（`clearData: false`, `isStale: true` 保留旧数据）而不触动 `none` 策略项。
   - 覆盖 `AppCore` 断线重连后单轨调用 `attemptAutoRelogin()`、`invalidToken` 触发 `_resetToLogin()`、`transientFailure` 不退登、重登成功后对 `MpwMyWarList` / `McrRoomInfo` / `CcrRoomInfo` / `MfrRoomInfo` / `WatchWarList` / `SpmWarList` 触发热资源重拉。
3. **更新既有受影响测试（共 10 个文件）**：
   - `tests/app-core-bootstrap.test.mjs`、`tests/auth-user-store.test.mjs`、`tests/domain-read-model-registry.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`、`tests/local-settings-store.test.mjs`、`tests/infra-batch1.test.mjs`、`tests/infra-egret-boundary.test.mjs`、`tests/internal-modules.test.mjs`、`tests/timer-heartbeat.test.mjs`、`tests/ws-rpc-manager.test.mjs`（含 Push 数量守卫 `98 -> 97`，以及新增静态守卫断言 `src/` 内零 `Sha1Generator`、零 `reqRawLogin`、零 `KEY_PASSWORD` 写入）。

### 7.3 全量验证命令
- **客户端**（`d:\Project\TinyWars\TinyWarsClientInVite`）：
  ```powershell
  npm run check
  npm test
  npm run build
  npm run testEgretCircleRef
  ```
- **服务端**（`d:\Project\TinyWars\TinyWarsGameServerCs`）：
  ```powershell
  dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal
  dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal
  ```

### 7.4 本地真机 `Twgs.MainServer` + MySQL 联调 8 项手测验收点
1. **存量账号透明升级**：用老 MySQL 中 `VARCHAR(27)` 的 27 位 SHA-1 账号登录，验证启动时自动 `ALTER TABLE` 扩容至 `VARCHAR(255)`，登录成功后数据库中该行 `password` 已原地变为 `$pbkdf2-sha256$i=600000$...`，且 `localStorage` 无 `Password` 键（历史遗留 `Password` 键也被自动清理）。
2. **刷新停留在登录页 + 一键快速登录**：勾选记住登录后按 F5 刷新，页面停留在登录页、账号预填、密码框为空；直接点“登录”成功通过 `MsgUserLoginBySessionToken` 进入大厅。
3. **取消记住不落盘但断线可重连**：取消勾选记住并用账密登录，确认 `localStorage` 无 `SavedSessionToken`；重启服务端/断网恢复触发自动重连，依然能无感恢复会话；F5 刷新后不再支持免密快速登录。
4. **多标签页并发与单端登出**：开两个标签页登录同一账号，在标签页 A 主动登出，验证标签页 A 对应会话被吊销而标签页 B 依然正常在线收发。
5. **自助改密踢他端保本端**：双端在线时在 A 端改密，验证 B 端立即被踢下线且旧 Token 失效，A 端保持在线且本地已更新为新 Token。
6. **邮箱重置密码安全修复**：对绑定邮箱账号用错误验证码调用重置接口，无论新密码是否与旧密码相同均返回验证码错误；正确重置后验证全部设备被踢且旧 Token 全失效。
7. **游客登录 / 登出 / 转正**：先登录正式账号并勾选记住，登出后点游客登录再登出，确认正式账号本地 `SavedSessionToken` 未被覆盖、游客 `SilentLoginToken` 仍在；再次进游客并转正，确认老 `silentToken` 失效且旧游客端被踢。
8. **断线重连状态追平**：停留在房间或大厅页，断网期间另一账号变更房间准备状态/发送邮件/发广播，恢复网络后客户端自动重连并无感更新 `UserSelfInfo`、邮件/广播红点与当前房间成员状态（旧画面不白屏闪烁）。

#### Phase 4 验收记录（2026-12-27）
- **三仓基线提交**：
  - `TinyWarsExternals`: `7fa9953e3`（Phase 1：Proto 与错误码）
  - `TinyWarsGameServerCs`: `9f034d94`（Phase 2：PBKDF2、`UserSession`、Session Token 鉴权与 `isAutoRelogin` 轻量全补）
  - `TinyWarsClientInVite`: `17c2f316`（Phase 3：无头 `AuthController`、移除明文密码与 `Sha1Generator`、断线重连标脏同步）
- **全量自动化验证**：
  - **客户端**（`TinyWarsClientInVite`）：
    - `npm run check` (`tsc --noEmit`)：exit 0。
    - `npm test`：**709 / 709 pass**（含 `tests/auth-controller.test.mjs`、`tests/reconnect-sync.test.mjs`、Push 数量守卫 `97` 及零 `Sha1Generator`/`b64_sha1`/`reqRawLogin`/`KEY_PASSWORD` 守卫）。
    - `npm run testEgretCircleRef`：**7 / 7 pass**。
    - `npm run build` (`tsc && vite build`)：exit 0（`3145 modules transformed`）。
    - ESLint 检查 Phase 3 修改的 26 个 `src/*.ts` 文件：**0 新增错误**（23 处报错均位于既有未触碰代码行）。
  - **服务端**（`TinyWarsGameServerCs`）：
    - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit 0（0 警告，0 错误）。
    - `dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal`：**103 / 103 pass**。
- **本地真机 `Twgs.MainServer`（`DevelopmentA`, `ws://127.0.0.1:4000`）+ MySQL（`TinywarsLegacy`）+ Chrome（`http://127.0.0.1:5173`）8 项 E2E 验收**：
  - **启动自动迁移**：在 `User.password` 仍为 `varchar(27)`、`UserSession` 不存在时预置隔离测试账号（未触碰 `babygogogo` 与 `babytest1..5`）；首次启动 `Twgs.MainServer` 日志确认 `[Init] Expanding User.password from VARCHAR(27) to VARCHAR(255).` 与 `Table UserSession exists or is created successfully.`，MySQL 核实 `User.password` 为 `varchar(255) NOT NULL` 且 `usersession` 具备 `PRIMARY KEY`、`uk_tokenHash`、`idx_userId_lastUsed`、`idx_idleExpire`、`idx_absExpire` 全部索引。
  - **1. 存量账号透明升级与遗留明文清理**：预置旧版 `TinyWarsStorage_Legacy_Password` 与 `TinyWarsStorage_Legacy_RememberPassword` 刷新后在登录前即被自动清除；经实时 `UserLoginPanel` 登录 `p0b_legacy1` 进入 `Lobby`，MySQL `password` 原地从 27 字符升级为 93 字符 `$pbkdf2-sha256$i=600000$...`，`UserSession` 新增 `isPersistent=1` 会话（`idle_ttl=2592000`, `abs_ttl=7776000`）；`localStorage` 含 43 字符 `SavedSessionToken`、`SavedSessionAccount`，无 `Password` / `RememberPassword`。
  - **2. 刷新停留在登录页 + 一键快速登录**：刷新后未操作前停留在 `Login`（`isLoggedIn=false`），`UserLoginPanel` 自动预填 `p0b_legacy1`、密码框为空、记住勾选框可见；不输入密码直接点击登录仅发送 `MsgUserLoginBySessionToken`（未发送 `MsgUserLogin`）并成功进入 `Lobby`。
  - **3. 取消记住不落盘 + 真重启服务端自动重连 + 刷新不再免密**：取消勾选记住立即清除 `localStorage` 中 `SavedSessionToken`；以 `remember=false` 登录时 `localStorage` 无 `SavedSessionToken`，内存持有 43 字符临时会话（MySQL `isPersistent=0`, `idle_ttl=86400`, `abs_ttl=604800`, `loginCount=5`）；强杀并重启 `Twgs.MainServer` 后客户端自动发送 `MsgUserLoginBySessionToken` 无感恢复 `Lobby` 在线态且 `loginCount` 维持 `5` 未自增；随后 F5 刷新停留在 `Login` 且 `hasSavedSession=false`。
  - **4. 多标签页并发与单端登出**：Tab A（`remember=true`）与 Tab B（`remember=false`）并发登录同一账号；Tab A 主动 `logout()` 回到 `Login` 且其 Token 复验报 `18475`（`ExeUserLoginBySessionToken_0002`），Tab B 仍保持在线且 `reqUserGetOnlineUserIdArray()` 返回 `ok: true`。
  - **5. 自助改密踢他端保本端**：双端在线时 Tab A 调用 `changePassword` 成功；Tab B 立即收到 `MsgUserLogout`（`reason=0`）被踢回 `Login` 且旧 Token 报 `18475`；Tab A 保持在线并原地轮换为新 43 字符 Token 且同步写入 `localStorage`；MySQL 核实该账号仅保留 1 条新持久会话。
  - **6. 邮箱重置密码安全修复 + GM 改密 / 注册回包零密码**（协议级真机脚本验证）：对预置验证码的 `p0b_email1` 传入错误验证码，无论新密码是否与旧密码一致均返回 `6970`（`GrainUser_ExeUserResetPasswordWithEmail_0000`，消除 oracle）；正确验证码重置后双端均收到 `MsgUserLogout`（`reason=0`），旧 Token 均报 `18475`，旧密码报 `6930`，新密码登录成功；`MsgGmSetUserPassword.S` 与 `MsgUserRegister.S` 均未回传密码（注册入库为 93 字符 `$pbkdf2-sha256$i=600000$`），GM 改密后目标端被踢且旧 Token 报 `18475`。
  - **7. 游客登录 / 登出 / 转正**：保留正式账号 `SavedSessionToken` 刷新后进行游客登录与游客登出，正式账号 `SavedSessionToken` / `SavedSessionAccount` 与游客 `SilentLoginToken` 均完好未覆盖；MySQL 确认老游客密钥透明升级为 93 字符 `$pbkdf2-sha256$i=600000$`；浏览器端转正为 `p0b_upgraded` 后 `SilentLoginToken` 被清空，MySQL `password` 为 93 字符，旧游客会话 Token 报 `18475`，旧 `silentToken` 报 `18101`（`ExeUserSilentLogin_0003`）；*(注：浏览器转正时原并发 `guest_hold` 脚本因合并脚本抛错已提前达 60s 超时退出，随后补跑协议级双端游客 `completeAccount` 验证确认：主端保持在线并返回新 43 字符会话 Token，另一在线游客端立即收到 `MsgUserLogout` (`reason=0`)，旧双端 Token 均报 `18475`、旧 `silentToken` 报 `18101`、新 Token 登录成功。)*
  - **8. 断线重连状态追平 + SWR 无白屏**：`p0b_user2` 停留在 `McrRoomInfo(2)`（`p0b_legacy1` 已入房且 `isReady=false`，未读邮件 `0`，广播 `[]`，基线 `loginCount=2`）并预加载 `UserOnlineStateResource` 与 `UserPublicInfoResource`；断网期间由 `p0b_legacy1` 将房间成员切为已准备、创建 `room2` 发送真实邀请邮件并新增活跃广播；恢复连接后 `160ms` 内自动重连恢复登录且 `loginCount` 维持 `2` 未自增，`MailStore.unreadCount=1`（`checkIsRed()=true`），`Broadcasts_Store` 包含新广播 ID，`RoomPlayerInfoResource(2)` 更新为 `isReady=true` 且全程 `nullDataTransitions=0`（无白屏清空），`UserOnlineStateResource` 标脏（`isStale=true, hasData=true`）而 `UserPublicInfoResource` 未标脏（`isStale=false, hasData=true`）。
  - **控制台卫生**：全流程零 `pageerror`、零 `unhandledrejection`、零应用侧意外 `console.error`（仅存在刷新重定向前预期的 `wss://ws_legacy.tinywars.online/`、刻意断网 `ws://127.0.0.1:1/` 及服务端重启停机窗 `ws://127.0.0.1:4000/` 连接错误）。
- **环境清理确认**：已删除全部测试房间、测试广播、测试邮件、`UserSession` 测试行及临时测试账号（`userId >= 1000010`），核实 `mcrroom=0`、`mail=3`、`usersession=0`、`babygogogo` 与 `babytest1..5` 完好且保留升级后的 `User.password VARCHAR(255)` 列与 `UserSession` 表结构；已停止本地 `Twgs.MainServer` 与 Vite 守护进程，并删除全部 scratch 临时脚本与中间文件。
