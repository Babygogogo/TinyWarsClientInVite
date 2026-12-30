# Phase 0D-6b1：服务端会话一致性、`LogoutTypeId` 细分与 `MsgCommonServerDisconnect` `/healthz` 恢复闭环设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0D-6b1**（三仓联动、**零 `CommonProto.proto` 改动**：`TinyWarsExternals` `langTextGenerator` 一次补齐 11 条三语文案含 2 条 `0D-6b2` 预留；`TinyWarsGameServerCs` 扩充 `LogoutTypeId` 至 7 项、修复 GM 封禁漏撤全部 `UserSession`、`UserConnectionMap` / `INetService` 新增原子 `removeUserConnectionsBySessionId` / `deleteUserConnectionsBySessionId` 实现主动登出按 `(userId, sessionId)` 联动踢出同会话其它连接、全量改发精准登出原因；`TinyWarsClientInVite` 按 `activeSessionToken` 比对防误杀清理本地 Token、扩展 `NetworkStore` 断连与探活状态、导出 `Networks_Manager.manualReconnect()`、`AppCore` 实现 `MsgCommonServerDisconnect` 后的 `/healthz` 退避自动探活恢复 + 手动立即重连确认框；以及完整双仓单测、既有守卫复验与本地 `Twgs.MainServer` + 真实 Chrome 3 场景 E2E 验收）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-30 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（基线提交：Client `c999a502` + `9a1b13c5` + 本次 Phase 4 修复与验收回写 / Server `c1e2cc05` / Externals `bb8e78ed2`；详见 §8）。
>
> **前置基线**：`0A`～`0E-4b2b`、`0D-1`～`0D-6a` 已完成（Client `181342bf` / Server `5d6f50b5` / Externals `e674708ce`）。
>
> **后续关联路线（已锁定执行顺序）**：
> - `0D-6b2`（**100% 单仓纯前端**，复用本单预留的 `A1082` / `A1083`）：`IndexedDbAccessor` 健康态 Store（`blocked` / `closedByVersionChange` / `versionError` / `degraded`）与 `Store1Impl` / `Store2Impl` 内存 `_cache` 失效接口、`BroadcastChannel`（+ `storage` 兜底）跨 Tab 会话/语言/本地设置/IDB 缓存失效同步。
> - `0E-4c`：Core 侧统一 `openLegacyPanel` / `closeLegacyPanel` 懒打开门面、`AllSkins.json` 移出 `AssetLoader` 通配 glob、`eslint.config.ts`（`ignores: ["dist/**", "src/proto/**"]` + React 规则边界）、`utils/publisher/index.js` 严格替换断言、`vite:preloadError` 兜底与 `index.html` / `DomHost` 防 Tailwind Preflight 冲垮预整备。
> - `npm install react react-dom tailwindcss`：启动 React-First 最小壳与垂直切片迁移。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（5 项）

基于三仓当前源码核实（基线 Client `181342bf` / Server `5d6f50b5` / Externals `e674708ce`），在启动 `0D-6b2` 浏览器跨 Tab 同步与 React-First 单页常驻改造前，会话撤销、登出原因与停服断连恢复存在以下 5 项实测缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **`LogoutTypeId` 语义过于粗糙，全部强制下线复用 `SelfRequest(0)`** | Server [Constants.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/users/Constants.cs#L20-L24)、Client [Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Constants.ts#L15-L19) 仅有 `SelfRequest` / `LoginCollision` / `NetworkFailure` 3 项；[NmhGmSetUserPrivilege.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPrivilege.cs#L128)、[NmhGmSetUserPassword.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPassword.cs#L67-L70)、[NmhUserSetPassword.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserSetPassword.cs#L76)、[GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L936) & [L1173](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L1173) 均下发 `SelfRequest` | 用户被封号、被改密、游客转正或同会话其它标签页登出时，界面统一误弹“您已成功退出登陆”（`A0005`），且客户端无法针对性清理本地 Token。 |
| 2 | **GM 封禁漏撤全部数据库 `UserSession`** | [NmhGmSetUserPrivilege.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPrivilege.cs#L127-L129) 在 `!newPrivilege.getCanLogin()` 时仅调用了 `kickConnections`，漏掉 `StoreForUserSession.revokeAllSessionsForUserAsync(targetUserId)`（对比 [NmhGmSetUserPassword.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPassword.cs#L58) 已调用） | 封号后历史持久 `SessionToken` 仍留在 `UserSession` 表中；一旦解封，旧设备/泄露 Token 仍可直接免密恢复登录。 |
| 3 | **主动登出未联动踢出共享同一 `sessionId` 的其它在线连接** | [UserConnectionMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/UserConnectionMap.cs#L14) 已维护 `_connectionToSessionId`，但 [NmhUserLogout.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserLogout.cs#L25-L42) 撤销 DB `sessionId` 后仅移除并回复当前 `connectionId` | 同浏览器双 Tab 共享同一持久 `sessionToken` 时，Tab A 点登出撤销 DB 会话后，Tab B 仍留在服务端在线连接表内并可继续发请求，直到手动刷新或断连。 |
| 4 | **客户端收到强制登出推送后未清理本地 `SavedSessionToken` / `SilentLoginToken`** | Client [Users_Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L270-L277) 与 [L994-L1005](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L994-L1005) 仅清空内存态；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L595-L606) 调 `Users_Model.updateOnMsgUserLogout()` 清空 `_activeSessionToken`，却未处置 `LocalData_Storage` 中已失效的 `SavedSessionToken` / `SilentLoginToken` | 被封号、其它设备改密或游客转正踢回登录页后，登录页仍展示已失效的“已记住会话可直接登录”，直到用户再点一次报错才消失；同时 `AuthControllerSnapshot.hasSavedSession` 与真实态脱节。 |
| 5 | **`MsgCommonServerDisconnect` 永久关闭自动重连且无 `/healthz` 恢复闭环** | Server [NetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs#L184), [L253](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs#L253), [L585-L589](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs#L585-L589) 停机排空下发 `MsgCommonServerDisconnect`；Client [Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L652-L658) 永久置 `_canAutoReconnect = false` 且无 `manualReconnect()`；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L486-L494) 仅弹无按钮的 `showAlert(B0025, A0020)` | 服务端滚服/重启几十秒恢复后，已打开的客户端彻底失联，玩家只能手动 F5；`0D-6a` 已落地的公开只读 `GET /healthz` 尚未被断连恢复流程消费。 |

> [!NOTE]
> **零协议改动核实**：经检索 [CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L4450-L4456) 与 [L4739-L4749](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L4739-L4749)，`MsgCommonServerDisconnect.S.errorCode` 与 `MsgUserLogout.S.reason` 均为 `int32`，**无需**修改 `CommonProto.proto` 或重跑 `ProtoGenerator`。

### 1.2 已锁定决策表（2026-12-30，`1A / 2A / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：`LogoutTypeId` 枚举细分** | **方案 A（7 项）** | 保留 `SelfRequest(0)` / `LoginCollision(1)` / `NetworkFailure(2)`；双仓新增 `AccountBanned(3)`、`PasswordChanged(4)`、`AccountCompleted(5)`、`SessionRevoked(6)`。 |
| **决策 2：服务端撤销/同会话踢出与客户端 Token 清理** | **方案 A（精准比对）** | 服务端：`NmhGmSetUserPrivilege` 封禁必在回复/推送前先 `revokeAllSessionsForUserAsync(targetUserId)` 再以 `AccountBanned` 踢全连接；`NmhUserLogout` 撤销 DB `sessionId` 后按 `(userId, sessionId)` 原子移除并以 `SessionRevoked` 踢出同会话其它在线连接（不影响不同 `sessionId` 的其它设备）。客户端：必须在 `_activeSessionToken` 被清空**之前**完成处置——`AccountBanned` 无条件清 `SavedSessionToken` + `SavedSessionAccount`；`PasswordChanged` / `AccountCompleted` / `SessionRevoked` 仅在 `(activeToken != null) && (LocalData_Storage.getSavedSessionToken() === activeToken)` 时清（防同浏览器双 Tab 改密竞态误杀新 Token）；`AccountCompleted` 同步无条件清失效 `SilentLoginToken`；`SelfRequest` / `LoginCollision` / `NetworkFailure` 推送分支不清理 `SavedSessionToken`；最后刷新 `AuthController` 快照。 |
| **决策 3：`MsgCommonServerDisconnect` 恢复与 `/healthz` 探活** | **方案 A（自动退避 + 手动立即探）** | `NetworkStore` 扩展 `disconnectReason`、`healthProbeStatus`、`nextHealthProbeDelayMs`；`Networks_Manager` 导出 `manualReconnect()`；`AppCore` 收到 `MsgCommonServerDisconnect` 后启动单飞 `/healthz` 退避探活（`[5s, 10s, 15s, 30s]` + `±15%` 抖动，5s 超时，`credentials: "omit"`，`cache: "no-store"`），联动 `GameHidden`/`GameShown` 切后台暂停、回前台立即探一次；`200 {"status":"ok"}` 后自动 toast `A1081` 并调 `manualReconnect()`，复用既有 `attemptAutoRelogin()` 无缝重登；旧弹窗升级为 `showConfirm`（标题 `B0025`、正文 `A1079`、按钮 `B1570`“立即重连” / `B1571`“稍候”），点击调用 `triggerServerHealthProbeNow()`（仍在维护仅轻 toast `A1080`，不反复弹窗骚扰）。 |
| **决策 4：`langTextGenerator` 三语文案（含 `0D-6b2` 预留）** | **方案 A（11 条一次发布）** | 从实测下一空位 `A1075` 与 `B1570` 起新增：`A1075`–`A1078`（4 条新登出原因）、`A1079`–`A1081`（维护自动探活/仍在维护/恢复重连）、`B1570`–`B1571`（“立即重连”/“稍候”），并顺手预留 `0D-6b2` 用的 `A1082`–`A1083`（IDB 版本变更刷新提示 / 阻塞降级内存模式提示），使 `0D-6b2` 保持 100% 单仓纯前端施工。 |
| **决策 5：测试矩阵、守卫与真机 E2E** | **方案 A（完整 3 场景 E2E）** | 服务端更新 `AuthFlowAndRevocationTests.cs` 4 条断言并新增封禁全会话撤销、同 `sessionId` 登出联动（保留其它设备 `sessionId` 及 `endedSessionStartTimestamp` 边界）、`UserConnectionMap.removeUserConnectionsBySessionId` 单测，跑通全量 `dotnet test`；客户端新建 `tests/session-logout-and-disconnect-recovery.test.mjs`，扩展 4 份既有单测，复验全部 AST/Barrel/常量内联守卫、`npm run check`、`npm run build`；完成本地 `Twgs.MainServer` + 真实 Chrome（`chrome-devtools-local` MCP）3 场景 E2E（覆盖 `vite dev` 与 `vite preview`）。 |

### 1.3 明确非目标与红线

- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm / NuGet 包，不新增 `src/react/**`。
- **零** `CommonProto.proto`、`MessageCodes`、`ServerErrorCode`、`ClientErrorCode` 改动；**零** MySQL 表结构迁移；**零** Orleans Grain 接口签名改动（`IGrainUser` 保持原样）。
- **零**三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）导出清单与顺序改动。
- **严格保持** `AppSessions_DomainReadModelRegistry` 注册清单为 **`84` 项**，客户端 Push 监听器严格保持 **`23` 文件 / `97` 条唯一 Push**。
- **不涉及** `0D-6b2` 业务逻辑（`IndexedDbAccessor` 健康态 Store、`Store1Impl` / `Store2Impl` 内存 `_cache` 失效、`BroadcastChannel` / `storage` 跨 Tab 同步——本单仅在 `langTextGenerator` 中预留 `A1082` / `A1083` 文案，代码留待 `0D-6b2`）。
- **不涉及** `0E-4c`（`openLegacyPanel` / `closeLegacyPanel`、`AllSkins.json` 脱钩、`eslint.config.ts`、`utils/publisher/index.js`、`vite:preloadError`、Preflight 样式防护）。
- **不修改** `src/lang/TextType.ts` / `src/lang/CommonText.{0,1,2}.json` 手工内容（必须由 `TinyWarsExternals/utils/langTextGenerator/publish.bat` 生成）；**不修改** 任何 `.exml`、`AllSkins.json`、`default.res.json`、根 `README.md`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 三仓受影响文件精确审计表、Tri-barrel/TDZ 与守卫核验、目标架构与时序图

### 2.1 三仓受影响文件精确审计表

| 仓库 | 性质 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| `TinyWarsExternals` | 修改 | [utils/langTextGenerator/src/CommonText.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts#L25829-L25834)<br>（及 [L33648-L33653](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts#L33648-L33653)） | 新增 `A1075`–`A1083`（9 条）与 `B1570`–`B1571`（2 条）三语文案（含 2 条 `0D-6b2` 预留） |
| `TinyWarsExternals` | 生成 | `utils/langTextGenerator/dist/*`（经 `publish.bat`） | 运行 `cmd /c publish.bat` 重新编译并输出客户端 `src/lang/TextType.ts` 与 `src/lang/CommonText.{0,1,2}.json` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Common/src/users/Constants.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/users/Constants.cs#L20-L24) | `LogoutTypeId` 新增 `AccountBanned = 3`、`PasswordChanged = 4`、`AccountCompleted = 5`、`SessionRevoked = 6` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Common/src/Net/UserConnectionMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/UserConnectionMap.cs#L90-L120) | 新增原子 `removeUserConnectionsBySessionId(int userId, long sessionId, out uint? endedSessionStartTimestamp)` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Common/src/Net/INetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/INetService.cs#L19-L20) | 新增 `deleteUserConnectionsBySessionId(int userId, long sessionId, out uint? endedSessionStartTimestamp)` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Net/NetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs#L640-L645) | 实现 `deleteUserConnectionsBySessionId`，委托 `_userConnectionMap.removeUserConnectionsBySessionId` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/netMessageHandler/user/NmhUserLogout.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserLogout.cs#L25-L42) | 撤销 DB `sessionId` 后移除同 `sessionId` 其它在线连接、合并 `endedSessionStartTimestamp` 调 `updateOnLogout`、回复 `SelfRequest` 并推送 `SessionRevoked` 给同会话兄弟连接 |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPrivilege.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPrivilege.cs#L114-L130) | `!newPrivilege.getCanLogin()` 时先 `StoreForUserSession.revokeAllSessionsForUserAsync(targetUserId)` 再以 `AccountBanned` 踢全连接 |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPassword.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPassword.cs#L67-L70) | 踢出原因由 `SelfRequest` 改为 `PasswordChanged` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/netMessageHandler/user/NmhUserSetPassword.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserSetPassword.cs#L76) | 踢出原因由 `SelfRequest` 改为 `PasswordChanged` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Grains.Common/src/Users/GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L936)<br>（及 [L1173](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L1173)） | `exeUserCompleteAccount` 踢旧连接改为 `AccountCompleted`；`exeUserResetPasswordWithEmail` 踢全连接改为 `PasswordChanged` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer.Tests/TestInfrastructure/AuthTestHarness.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/AuthTestHarness.cs#L458-L515) | `InMemoryAuthNetService` 实现 `deleteUserConnectionsBySessionId` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer.Tests/AuthFlowAndRevocationTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/AuthFlowAndRevocationTests.cs#L198-L436) | 更新 4 处断言（L237/L284/L359/L390），新增 GM 封禁撤会话、同 `sessionId` 登出联动与 `UserConnectionMap` 边界单测 |
| `TinyWarsClientInVite` | 生成 | `src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json` | 由 `langTextGenerator/publish.bat` 自动生成，严禁手改 |
| `TinyWarsClientInVite` | 修改 | [src/users/Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Constants.ts#L15-L19) | `LogoutTypeId` 新增 `AccountBanned`、`PasswordChanged`、`AccountCompleted`、`SessionRevoked`（显式赋数值 `0`–`6` 防错位） |
| `TinyWarsClientInVite` | 修改 | [src/users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L994-L1005) | `_onNotifyMsgUserLogout` 补齐 4 个新原因的三语 Toast；导出纯职责辅助 `cleanupLocalTokensForLogoutReason(reason)`（在清空 `_activeSessionToken` 前被 `AppCore` 调用） |
| `TinyWarsClientInVite` | 修改 | [src/appSessions/AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L62-L68) | 通过现有 `MsgUserLogout` 监听自动同步快照（确保在 `AppCore` 清理完本地 Token 后 `hasSavedSession` / `savedAccount` 立即更新；核查并保证清理顺序） |
| `TinyWarsClientInVite` | 修改 | [src/appSessions/NetworkStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NetworkStore.ts#L12-L80) | 新增 `DisconnectReason`、`HealthProbeStatus`、`disconnectReason`、`healthProbeStatus`、`nextHealthProbeDelayMs` |
| `TinyWarsClientInVite` | 修改 | [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L578-L662) | `MsgCommonServerDisconnect` 写入 `disconnectReason: "serverMaintenance"`；`_onConnectionOpened` 重置断连与探活字段；导出 `manualReconnect(): boolean` |
| `TinyWarsClientInVite` | 修改 | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L229)<br>（及 [L280-L281](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L280-L281), [L363](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L363), [L461](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L461), [L486](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L486), [L595-L606](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L595-L606)） | `_onMsgUserLogout` 在 `Users_Model.updateOnMsgUserLogout()` 前调用 Token 精准清理；`_onMsgCommonServerDisconnect` 启动 `/healthz` 单飞退避探活（联动 `GameHidden`/`GameShown`）并升级为 `showConfirm`“立即重连”；导出 `triggerServerHealthProbeNow()` 与 `setHealthProbeRuntimeForTest()`；`resetForTest()` 完整清理探活状态 |
| `TinyWarsClientInVite` | 新建 | `tests/session-logout-and-disconnect-recovery.test.mjs` | 覆盖全部 7 种 `LogoutTypeId` Toast 与防误杀 Token 清理、同 Tab 竞态保护、`MsgCommonServerDisconnect` `/healthz` 退避/抖动/切后台暂停/手动重连/自动重登与 `resetForTest` 清理 |
| `TinyWarsClientInVite` | 扩展 | `tests/network-lang-store.test.mjs`<br>`tests/ws-rpc-manager.test.mjs`<br>`tests/auth-controller.test.mjs`<br>`tests/app-core-bootstrap.test.mjs` | 适配 `NetworkStore` 新字段、测 `manualReconnect()` 与 `MsgCommonServerDisconnect` 状态、测登出后 `AuthControllerSnapshot.hasSavedSession` 同步及 `AppCore` 探活清理 |

### 2.2 Tri-barrel 导出顺序、零 TDZ 与既有守卫核验

以下相关导出在 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 中的精确行号已核实（**三份 Barrel 均零改动**）：

- L8：`export * as UiBridges_AppUiBridge from "./uiBridges/AppUiBridge.ts";`
- L26：`export * as AppSessions_NetworkStore from "./appSessions/NetworkStore.ts";`
- L254：`export * as Lang_TextType from "./lang/TextType.ts";`
- L371：`export * as Helpers_Compatibility from "./helpers/Compatibility.ts";`
- L376：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`
- L397：`export * as Lang_Utils from "./lang/Utils.ts";`
- L403：`export * as LocalData_Storage from "./localData/Storage.ts";`
- L451：`export * as Networks_Manager from "./networks/Manager.ts";`
- L455：`export * as Notifications_Dispatcher from "./notifications/Dispatcher.ts";`
- L572：`export * as Urls_Utils from "./urls/Utils.ts";`
- L573：`export * as Users_Constants from "./users/Constants.ts";`
- L574：`export * as Users_Model from "./users/Model.ts";`
- L578：`export * as AppSessions_AuthController from "./appSessions/AuthController.ts";`

**零 TDZ 保证**：
- `AppSessions_AppCore`（L376）早于 `Lang_Utils`（L397）、`LocalData_Storage`（L403）、`Networks_Manager`（L451）、`Notifications_Dispatcher`（L455）、`Urls_Utils`（L572）、`Users_Constants`（L573）、`Users_Model`（L574）与 `AppSessions_AuthController`（L578）；**严禁**在 `AppCore.ts` 模块顶层读取上述任何命名空间，全部仅在运行时函数体/回调闭包内访问。
- `Users_Model`（L574）晚于 `LocalData_Storage`（L403）、`Lang_TextType`（L254）、`Lang_Utils`（L397）与 `Users_Constants`（L573），安全无 TDZ。

**既有守卫红线清单**：
1. `tests/internal-modules.test.mjs`：三份 Barrel 零改动，零循环顶层求值 / 零 TDZ。
2. `tests/constant-map-inlining.test.mjs`：新增所有 `Lang_TextType.TextType.A1075`–`A1081` / `B1570`–`B1571` 访问**必须**使用静态 3 段式成员访问（严禁别名、解构或动态下标）。
3. `tests/domain-read-models-lifecycle.test.mjs`：`DomainReadModelRegistry` 注册总数严格保持 **`84` 项**。
4. `tests/ws-rpc-manager.test.mjs`：客户端 Push 监听器严格保持 **`23` 文件 / `97` 条唯一 Push**（不新增 Push 监听，仅扩展既有 `MsgUserLogout` 与 `MsgCommonServerDisconnect` 回调逻辑）。
5. `tests/infra-egret-boundary.test.mjs`：Core 层严禁引入 `Egret_*`、`Stages_*`、`Ui_*`、`GamePanels_*`。

### 2.3 目标架构拓扑与核心时序图

```mermaid
flowchart TD
    subgraph Server["TinyWarsGameServerCs"]
        GM_PRIV["NmhGmSetUserPrivilege\n(封禁: revokeAllSessions + AccountBanned)"]
        GM_PWD["NmhGmSetUserPassword\n(revokeAllSessions + PasswordChanged)"]
        U_PWD["NmhUserSetPassword\n(revokeAll + PasswordChanged)"]
        G_USER["GrainUser\n(转正: AccountCompleted / 邮箱重置: PasswordChanged)"]
        U_LOGOUT["NmhUserLogout\n(revokeSessionById + deleteUserConnectionsBySessionId)"]
        UCM["UserConnectionMap\n_connectionToSessionId 原子按会话移除"]
        NET_SVC["NetService\n停机下发 MsgCommonServerDisconnect"]
        HEALTHZ["GET /healthz\n(200 ok / 503 unavailable, ACA-Origin: *)"]
    end

    subgraph Client["TinyWarsClientInVite (Core)"]
        WS_MGR["Networks_Manager\nmanualReconnect() + disconnectReason"]
        NET_STORE["AppSessions_NetworkStore\ndisconnectReason / healthProbeStatus / nextHealthProbeDelayMs"]
        APP_CORE["AppSessions_AppCore\n_onMsgUserLogout (先清 Token 再 resetToLogin)\n/healthz 单飞退避探活 + triggerServerHealthProbeNow()"]
        U_MODEL["Users_Model\ncleanupLocalTokensForLogoutReason(reason)\n7 枚举三语 Toast"]
        AUTH_CTRL["AppSessions_AuthController\nattemptAutoRelogin() + hasSavedSession 同步"]
        LOCAL["LocalData_Storage\nSavedSessionToken / SilentLoginToken"]
        COMPAT["Helpers_Compatibility\nGameHidden / GameShown"]
    end

    GM_PRIV --> UCM
    GM_PWD --> UCM
    U_PWD --> UCM
    G_USER --> UCM
    U_LOGOUT --> UCM
    UCM -->|"MsgUserLogout(reason=0..6)"| APP_CORE
    APP_CORE -->|"1. 比对 activeToken 清理"| U_MODEL
    U_MODEL --> LOCAL
    APP_CORE -->|"2. resetToLogin + 同步快照"| AUTH_CTRL
    NET_SVC -->|"MsgCommonServerDisconnect"| WS_MGR
    WS_MGR --> NET_STORE
    WS_MGR --> APP_CORE
    COMPAT -->|"暂停 / 立即探测"| APP_CORE
    APP_CORE -->|"GET /healthz (5s-10s-15s-30s ±15%)"| HEALTHZ
    HEALTHZ -->|"200 ok"| WS_MGR
    WS_MGR -->|"NetworkConnected"| AUTH_CTRL
```

```mermaid
sequenceDiagram
    participant TabA as "Tab A (共享 token1)"
    participant Srv as "Twgs.MainServer + UserSession DB"
    participant TabB as "Tab B (共享 token1)"

    TabA->>Srv: MsgUserLogout (requestId=N)
    Srv->>Srv: deleteFromUserConnection(connA) -> sessionId=sid1
    Srv->>Srv: StoreForUserSession.revokeSessionByIdAsync(sid1)
    Srv->>Srv: deleteUserConnectionsBySessionId(userId, sid1) -> [connB]
    Srv-->>TabA: reply MsgUserLogout(reason = SelfRequest)
    Srv-->>TabB: push MsgUserLogout(reason = SessionRevoked)
    Note over TabB: AppCore 先调 cleanupLocalTokensForLogoutReason(SessionRevoked)
    TabB->>TabB: SavedSessionToken === activeToken(token1) -> 清理 SavedSessionToken
    TabB->>TabB: updateOnMsgUserLogout() + DomainReadModelRegistry.handleUserLogout() + gotoLogin()
    TabB->>TabB: Toast A1078 + AuthControllerSnapshot.hasSavedSession = false
```

```mermaid
sequenceDiagram
    participant Srv as "Twgs.MainServer"
    participant Mgr as "Networks_Manager"
    participant Core as "AppCore + /healthz Probe"
    participant UI as "Legacy Confirm / 未来 React 横幅"

    Srv-->>Mgr: push MsgCommonServerDisconnect(ServerDisconnect0001)
    Mgr->>Mgr: canAutoReconnect = false, disconnectReason = "serverMaintenance"
    Mgr-->>Core: dispatch MsgCommonServerDisconnect
    Core->>UI: showConfirm(B0025, A1079, "立即重连"/B1570, "稍候"/B1571)
    Core->>Core: 启动单飞探活 (5s -> 10s -> 15s -> 30s ±15%, GameHidden 暂停)
    UI->>Core: 用户点击 "立即重连" -> triggerServerHealthProbeNow()
    Core->>Srv: GET /healthz
    Srv-->>Core: 503 {"status":"unavailable"}
    Core->>UI: Toast A1080 (仍在维护，不重复弹窗)
    Note over Core,Srv: 服务端重启就绪
    Core->>Srv: GET /healthz (退避或回前台触发)
    Srv-->>Core: 200 {"status":"ok"}
    Core->>UI: Toast A1081 (服务器已恢复，正在重连)
    Core->>Mgr: manualReconnect()
    Mgr->>Srv: WebSocket 重建连接
    Srv-->>Mgr: WS Open -> NetworkConnected
    Mgr->>Mgr: reset disconnectReason = "none", healthProbeStatus = "idle"
    Core->>Core: attemptAutoRelogin() (复用未过期的 UserSession)
```

---

## 3. 改造项 1（`TinyWarsExternals`）：`langTextGenerator` 三语文案补齐（含 `0D-6b2` 预留）

### 3.1 新增文案明细（11 条，紧接已核实末尾 `A1074` 与 `B1569`）

在 [CommonText.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts#L25829-L25834) 的 `[TextType.A1074]` 后追加 `A1075`–`A1083`，在 [L33648-L33653](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts#L33648-L33653) 的 `[TextType.B1569]` 后追加 `B1570`–`B1571`：

| TextType | 归属 | 中文（0） | 英文（1） | 西班牙语（2） |
| :--- | :-: | :--- | :--- | :--- |
| `A1075` | `0D-6b1`（`AccountBanned`） | `您的账号已被封禁，已自动下线。` | `Your account has been banned. You have been logged out.` | `Tu cuenta ha sido suspendida. Se ha cerrado la sesión.` |
| `A1076` | `0D-6b1`（`PasswordChanged`） | `账号密码已修改，请重新登录。` | `Your password has been changed. Please log in again.` | `Tu contraseña ha sido cambiada. Por favor, inicia sesión de nuevo.` |
| `A1077` | `0D-6b1`（`AccountCompleted`） | `游客账号已绑定为正式账号，请使用新账号登录。` | `This guest account has been upgraded to a full account. Please log in with your new account.` | `Esta cuenta de invitado se ha convertido en una cuenta completa. Inicia sesión con tu nueva cuenta.` |
| `A1078` | `0D-6b1`（`SessionRevoked`） | `当前登录会话已失效，请重新登录。` | `Your login session has been revoked. Please log in again.` | `Tu sesión ha sido revocada. Por favor, inicia sesión de nuevo.` |
| `A1079` | `0D-6b1`（维护弹窗正文） | `服务器正在维护或重启，正在自动检测服务恢复状态，恢复后将尝试自动重连。` | `The server is under maintenance or restarting. Checking automatically and will reconnect once it is back online.` | `El servidor está en mantenimiento o reiniciándose. Se comprobará automáticamente y se reconectará cuando vuelva a estar disponible.` |
| `A1080` | `0D-6b1`（仍在维护 Toast） | `服务器仍在维护中，请稍后再试。` | `The server is still under maintenance. Please try again later.` | `El servidor sigue en mantenimiento. Inténtalo de nuevo más tarde.` |
| `A1081` | `0D-6b1`（服务已恢复 Toast） | `服务器已恢复，正在自动重连……` | `Server is back online. Reconnecting...` | `El servidor está en línea de nuevo. Reconectando...` |
| `A1082` | `0D-6b2` 预留（IDB 版本冲突/被其他 Tab 升级） | `检测到本地数据已在新版本标签页中更新，请刷新当前页面以继续使用。` | `Local data was updated by a newer version in another tab. Please refresh this page to continue.` | `Los datos locales se actualizaron con una versión más nueva en otra pestaña. Actualiza esta página para continuar.` |
| `A1083` | `0D-6b2` 预留（IDB 阻塞/降级内存模式） | `本地存储暂不可用，当前仅使用临时内存缓存，刷新页面后部分离线数据可能丢失。` | `Local storage is temporarily unavailable. Using in-memory mode; some cached data may be lost after refresh.` | `El almacenamiento local no está disponible temporalmente. Usando modo en memoria; algunos datos en caché podrían perderse al actualizar.` |
| `B1570` | `0D-6b1`（维护弹窗确认按钮） | `立即重连` | `Reconnect` | `Reconectar` |
| `B1571` | `0D-6b1`（维护弹窗取消按钮） | `稍候` | `Wait` | `Esperar` |

> [!CAUTION]
> **读取与生成约束**：严禁整份读取 `CommonText.ts`（约 36.6k 行），仅使用精确行范围读写。编辑完成后在 `../TinyWarsExternals/utils/langTextGenerator` 下执行 `cmd /c publish.bat`（内部执行 `tsc` 与 `node ./dist/index.js`），严禁手改 `TinyWarsClientInVite/src/lang/TextType.ts` 或 `src/lang/CommonText.{0,1,2}.json`。

---

## 4. 改造项 2（服务端 `TinyWarsGameServerCs`）：`LogoutTypeId` 细分、封禁全会话撤销与同 `sessionId` 联动踢出

### 4.1 [Twgs.Common/src/users/Constants.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/users/Constants.cs#L20-L24)

扩展 `LogoutTypeId`（共 7 项，与客户端 `src/users/Constants.ts` 严格数值一一对应）：

```csharp
public static class LogoutTypeId {
    public const int SelfRequest                                    = 0;
    public const int LoginCollision                                 = 1;
    public const int NetworkFailure                                 = 2;
    public const int AccountBanned                                  = 3;
    public const int PasswordChanged                                = 4;
    public const int AccountCompleted                               = 5;
    public const int SessionRevoked                                 = 6;
}
```

### 4.2 [UserConnectionMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/UserConnectionMap.cs#L90-L120)、[INetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/INetService.cs#L19-L20)、[NetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs#L640-L645) 与 [AuthTestHarness.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/AuthTestHarness.cs#L509-L515)

在 `UserConnectionMap` 内新增单锁原子方法：

```csharp
public ConnectionIdType[] removeUserConnectionsBySessionId(
    int        userId,
    long       sessionId,
    out uint?  endedSessionStartTimestamp
) {
    lock (this._lock) {
        if (!this._userToConnections.TryGetValue(userId, out var connectionList)) {
            endedSessionStartTimestamp = null;
            return [];
        }

        List<ConnectionIdType>? removed = null;
        for (var i = connectionList.Count - 1; i >= 0; --i) {
            var cid = connectionList[i];
            if (this._connectionToSessionId.TryGetValue(cid, out var connSessionId) && (connSessionId == sessionId)) {
                connectionList.RemoveAt(i);
                _ = this._connectionToSessionId.Remove(cid);
                _ = this._connectionToUser.Remove(cid);
                (removed ??= []).Add(cid);
            }
        }

        if (connectionList.Count == 0) {
            _ = this._userToConnections.Remove(userId);
            endedSessionStartTimestamp = this._userOnlineStartTimestamp.Remove(userId, out var startTimestamp)
                ? startTimestamp
                : null;
        } else {
            endedSessionStartTimestamp = null;
        }

        return removed is null ? [] : [.. removed];
    }
}
```

- 在 `INetService` 新增：`public ConnectionIdType[] deleteUserConnectionsBySessionId(int userId, long sessionId, out uint? endedSessionStartTimestamp);`
- `NetService` 与 `InMemoryAuthNetService` 均直接委托 `_userConnectionMap.removeUserConnectionsBySessionId(...)`。
- **边界语义**：
  - 不匹配 `sessionId` 的连接（其它设备登录）及 `sessionId` 为 `null` 的历史连接不受影响；
  - 若本次移除导致 `connectionList` 清空，准确返回 `endedSessionStartTimestamp` 以便调用方触发 `updateOnLogout`；若仍有其它设备在线，返回 `null`（不结算在线时长）；
  - 倒序 `RemoveAt(i)` 保证原地移除安全且零额外集合分配。

### 4.3 [NmhUserLogout.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserLogout.cs#L25-L42)

```csharp
if (netService.deleteFromUserConnection(connectionId, out var endedSessionStartTimestamp, out var sessionId) is not { } requesterUserId) {
    NmhUserLogout._sendResponseForError(netService, connectionId, requestId, ServerErrorCode.Common_UserNotLoggedIn_0000);
    return;
}

ConnectionIdType[] siblingConnectionIds = [];
if (sessionId is { } sid) {
    await StoreForUserSession.revokeSessionByIdAsync(sid);
    siblingConnectionIds = netService.deleteUserConnectionsBySessionId(requesterUserId, sid, out var siblingEndedStartTimestamp);
    endedSessionStartTimestamp ??= siblingEndedStartTimestamp;
}

if (endedSessionStartTimestamp is { } startTimestamp) {
    await clusterClient.GetGrain<IGrainUser>(requesterUserId).updateOnLogout(startTimestamp, Timer.getCurrentTimestamp());
}

var response        = new MessageContainer();
var responseData    = (response.MsgUserLogout ??= new()).S ??= new();
responseData.Reason = Common.Users.Constants.LogoutTypeId.SelfRequest;
netService.reply(connectionId, requestId, response.createNetPacket());

if (siblingConnectionIds.Length > 0) {
    var kickMsg  = new MessageContainer();
    var kickData = (kickMsg.MsgUserLogout ??= new()).S ??= new();
    kickData.Reason = Common.Users.Constants.LogoutTypeId.SessionRevoked;
    netService.push(siblingConnectionIds, kickMsg.createNetPacket());
}
```

> [!IMPORTANT]
> **顺序不变量**：先执行 `deleteFromUserConnection`（使请求方立即离开在线表）→ 再 `revokeSessionByIdAsync`（先封死 DB 防止踢出窗口内用旧 Token 重连）→ 再 `deleteUserConnectionsBySessionId` 原子摘除共享同 `sid` 的兄弟连接并合并 `endedSessionStartTimestamp` → 结算 `updateOnLogout` → 回复请求方 `SelfRequest` → 推送 `SessionRevoked` 给兄弟连接。

### 4.4 [NmhGmSetUserPrivilege.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPrivilege.cs#L114-L130)

```csharp
// The requested action is legal from now on.
await targetUser.setEncodedUserPrivilege(newPrivilege.encode());

if (!newPrivilege.getCanLogin()) {
    await StoreForUserSession.revokeAllSessionsForUserAsync(targetUserId);
}

var response                = new MessageContainer();
var responseData            = (response.MsgGmSetUserPrivilege ??= new()).S ??= new();
responseData.UserId         = targetUserId;
responseData.UserPrivilege  = newPrivilege;

var encodedResponse = response.createNetPacket();
if (requesterUserId == targetUserId) {
    netService.replyAndPushToOtherUserConnections(connectionId, requestId, requesterUserId, encodedResponse);
} else {
    netService.reply(connectionId, requestId, encodedResponse);
    netService.push(targetUserId, encodedResponse);
}
await targetUser.exeUserGetPublicInfo(requesterUserId, connectionId, 0u);

if (!newPrivilege.getCanLogin()) {
    await targetUser.kickConnections(null, Common.Users.Constants.LogoutTypeId.AccountBanned);
}
```

将 `revokeAllSessionsForUserAsync(targetUserId)` 置于 `reply` / `push` / `kickConnections` **之前**，消除封禁生效与会话撤销之间的重登竞态窗口；即使管理员误封自己也能保证 DB 会话先清空再被 `AccountBanned` 踢下线。

### 4.5 全量 `LogoutTypeId` 调用点映射总表

| 场景 | 文件与行号 | 修改前 | 修改后 |
| :--- | :--- | :--- | :--- |
| 主动登出（请求方回复） | [NmhUserLogout.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserLogout.cs#L40) | `SelfRequest` | `SelfRequest`（不变） |
| 主动登出（同 `sessionId` 兄弟连接） | [NmhUserLogout.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserLogout.cs#L25-L42) | 无联动 | `SessionRevoked (6)` |
| 连接数上限 FIFO 驱逐 | [GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L704), [L772](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L772), [L842](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L842) | `LoginCollision` | `LoginCollision`（不变） |
| GM 封禁用户（`!canLogin`） | [NmhGmSetUserPrivilege.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPrivilege.cs#L128) | `SelfRequest`（且漏撤 DB 会话） | `revokeAllSessionsForUserAsync` + `AccountBanned (3)` |
| GM 重置密码 | [NmhGmSetUserPassword.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/gameMaster/NmhGmSetUserPassword.cs#L67-L70) | `SelfRequest` | `PasswordChanged (4)` |
| 用户自行修改密码（踢其它连接） | [NmhUserSetPassword.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserSetPassword.cs#L76) | `SelfRequest` | `PasswordChanged (4)` |
| 邮箱验证码重置密码（踢全连接） | [GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L1173) | `SelfRequest` | `PasswordChanged (4)` |
| 游客账号转正（踢旧连接） | [GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L936) | `SelfRequest` | `AccountCompleted (5)` |

---

## 5. 改造项 3（客户端 Core `TinyWarsClientInVite`）：精准登出处理、Token 防误杀清理与 `MsgCommonServerDisconnect` `/healthz` 恢复闭环

### 5.1 [src/users/Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Constants.ts#L15-L19)

显式写死数值与服务端 `Twgs.Common.Users.Constants.LogoutTypeId` 保持 1:1 锁定：

```ts
export const enum LogoutTypeId {
    SelfRequest      = 0,
    LoginCollision   = 1,
    NetworkFailure   = 2,
    AccountBanned    = 3,
    PasswordChanged  = 4,
    AccountCompleted = 5,
    SessionRevoked   = 6,
}
```

### 5.2 [src/users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L994-L1005)

1. 导出纯职责辅助函数 `cleanupLocalTokensForLogoutReason(reason: number | null | undefined): void`：

```ts
export function cleanupLocalTokensForLogoutReason(reason: number | null | undefined): void {
    if (reason === Users_Constants.LogoutTypeId.AccountBanned) {
        LocalData_Storage.clearSavedSessionToken();
        LocalData_Storage.clearSavedSessionAccount();
        return;
    }

    if (reason === Users_Constants.LogoutTypeId.AccountCompleted) {
        LocalData_Storage.clearSilentLoginToken();
    }

    if (
        (reason === Users_Constants.LogoutTypeId.PasswordChanged)
        || (reason === Users_Constants.LogoutTypeId.AccountCompleted)
        || (reason === Users_Constants.LogoutTypeId.SessionRevoked)
    ) {
        const activeToken = _activeSessionToken;
        if ((activeToken != null) && (LocalData_Storage.getSavedSessionToken() === activeToken)) {
            LocalData_Storage.clearSavedSessionToken();
            LocalData_Storage.clearSavedSessionAccount();
        }
    }
}
```

2. 扩展 `_onNotifyMsgUserLogout` 映射全部 7 项 `LogoutTypeId`（严格使用静态 3 段式 `Lang_TextType.TextType.*`）：
   - `SelfRequest` → `A0005`
   - `LoginCollision` → `A0006`
   - `NetworkFailure` → `A0013`
   - `AccountBanned` → `A1075`
   - `PasswordChanged` → `A1076`
   - `AccountCompleted` → `A1077`
   - `SessionRevoked` → `A1078`
   - 同时保留 `setIsLoggedIn(false); _syncAuthUserStore();`。

> [!IMPORTANT]
> **严格执行顺序不变量**：核实 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L229) 在 `Users_Model.init()`（[L280](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L280)）与 `AppSessions_AuthController.init()`（[L281](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L281)）**之前**注册了 `MsgUserLogout` 监听。因此 `AppCore._onMsgUserLogout`（[L595](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L595)）会在 `Users_Model._onNotifyMsgUserLogout` 与 `AuthController._onAuthStateEvent` 之前触发：
> 1. `AppCore._onMsgUserLogout(data)` **先**调用 `Users_Model.cleanupLocalTokensForLogoutReason(data?.msg?.getReason?.())`（此时 `_activeSessionToken` 尚未被清空，比对 100% 准确）；
> 2. **再**调用 `_resetToLogin()`（清空 `_activeSessionToken`、执行 `DomainReadModelRegistry.handleUserLogout()` 并跳登录页）；
> 3. 随后 `AuthController._onAuthStateEvent()` 被派发时，`LocalData_Storage.getSavedSessionToken()` 已处于最终一致态，快照 `hasSavedSession` / `savedAccount` 立即精准刷新。
>
> 同时需确认：`Users_Model.cleanupLocalTokensForLogoutReason` 在 `AppCore.resetForTest()` 或单独测试 `Users_Model._onNotifyMsgUserLogout` 时也可独立安全调用（幂等无副作用）。

### 5.3 [src/appSessions/NetworkStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NetworkStore.ts#L12-L80)

新增两个联合类型并在 `NetworkSnapshot` 中扩展 3 个字段（均纳入 `Object.is` 去重判断，`_INITIAL_SNAPSHOT` 与 `reset()` 自动回归默认）：

```ts
export type DisconnectReason =
    | "none"
    | "serverMaintenance";

export type HealthProbeStatus =
    | "idle"
    | "probing"
    | "pausedHidden"
    | "ready";

export type NetworkSnapshot = Readonly<{
    status                 : NetworkStatus;
    isConnected            : boolean;
    canAutoReconnect       : boolean;
    reconnectAttemptCount  : number;
    nextRetryDelayMs       : number | null;
    hasEverConnected       : boolean;
    disconnectReason       : DisconnectReason;
    healthProbeStatus      : HealthProbeStatus;
    nextHealthProbeDelayMs : number | null;
    revision               : number;
}>;
```

默认值：`disconnectReason: "none"`、`healthProbeStatus: "idle"`、`nextHealthProbeDelayMs: null`。

### 5.4 [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L578-L662)

1. 收到 `container.getMsgCommonServerDisconnect()`（[L652-L658](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L652-L658)）：
   ```ts
   if (container.getMsgCommonServerDisconnect()) {
       setCanAutoReconnect(false);
       _clearReconnectTimer();
       AppSessions_NetworkStore.updateState({
           canAutoReconnect : false,
           nextRetryDelayMs : null,
           disconnectReason : "serverMaintenance",
       });
   }
   ```
2. `_onConnectionOpened`（[L578-L591](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L578-L591)）：同步重置 `disconnectReason: "none"`、`healthProbeStatus: "idle"`、`nextHealthProbeDelayMs: null`。
3. 新增导出 `manualReconnect(): boolean`：
   ```ts
   export function manualReconnect(): boolean {
       if (_webSocketConnection?.isConnected === true) {
           return false;
       }

       _clearReconnectTimer();
       _reconnectAttemptCount = 0;
       setCanAutoReconnect(true);
       destroyConnection();
       initConnection();
       return true;
   }
   ```
   > `initConnection()` 会将 `status` 设为 `"reconnecting"`（因为 `hasEverConnected` 为 `true`）且 `canAutoReconnect: true`，不会重置 `_hasOnceWentToLobby`，建连成功后 `AppCore._onNotifyNetworkConnected()` 会自动触发 `AuthController.attemptAutoRelogin()`。

### 5.5 [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L229-L606)

#### （1）精确 `_onMsgUserLogout`

```ts
function _onMsgUserLogout(data: Notifications_Mapping.Mapping["MsgUserLogout"]): void {
    Users_Model.cleanupLocalTokensForLogoutReason(data?.msg?.getReason?.());
    _resetToLogin();
}
```

#### （2）`/healthz` 单飞退避自动恢复状态机

常量与参数：
- `HEALTH_PROBE_PATH = "/healthz"`
- `HEALTH_PROBE_BACKOFF_MS = [5_000, 10_000, 15_000, 30_000] as const`（超长停机封顶 `30_000` ms）
- `HEALTH_PROBE_TIMEOUT_MS = 5_000`
- 抖动系数：`0.85 + Math.random() * 0.3`（即 `±15%`，结果 `Math.max(100, Math.round(base * jitter))`）

可注入运行时适配器（供单测控制计时器 / `fetch` / `random` / `isGameHidden`，默认委托真实浏览器 API）：

```ts
export interface HealthProbeRuntimeAdapter {
    readonly fetchImpl      : typeof globalThis.fetch;
    readonly random         : () => number;
    readonly isGameHidden   : () => boolean;
    readonly setTimeout     : (callback: () => void, delayMs: number) => ReturnType<typeof globalThis.setTimeout>;
    readonly clearTimeout   : (handle: ReturnType<typeof globalThis.setTimeout>) => void;
    readonly getServerUrl   : () => string | null | undefined;
}
```

核心状态与方法：
- 模块级状态：`_healthProbeGeneration`、`_isHealthProbeActive`、`_healthProbeAttempt`、`_healthProbeTimerId`、`_healthProbeInFlight`、`_healthProbeAbortController`。
- `_NOTIFY_EVENTS` 新增 `{ type : "GameHidden", callback : _onGameHiddenForHealthProbe }` 与 `{ type : "GameShown", callback : _onGameShownForHealthProbe }`（复用现有 `_removeNotifyListeners` 生命周期，零额外监听器泄漏）。
- `_onNotifyNetworkConnected`（[L461](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L461)）：连接建立时先调用 `_stopServerHealthProbe({ resetStoreStatus : true })`，再继续原有自动重登逻辑。
- `_onMsgCommonServerDisconnect`（[L486](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L486)）：
  1. 启动后台探活 `_startServerHealthProbe()`（若已激活则不重复重置退避计时器）；
  2. 调用 `UiBridges_AppUiBridge.showConfirm(...)`：
     - `getTitle: () => Lang_Utils.getText(Lang_TextType.TextType.B0025)`
     - `getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A1079)`
     - `getTextForConfirm: () => Lang_Utils.getText(Lang_TextType.TextType.B1570)`
     - `getTextForCancel: () => Lang_Utils.getText(Lang_TextType.TextType.B1571)`
     - `showButtonClose: true`
     - `callback: () => { void triggerServerHealthProbeNow(); }`
- 导出 `triggerServerHealthProbeNow(): Promise<boolean>`：
  - 若已有在飞请求 `_healthProbeInFlight != null`，直接复用其 Promise（单飞）；
  - 否则立即取消当前待触发定时器、通过 `Urls_Utils.deriveServerHttpUrl(adapter.getServerUrl(), "/healthz")` 构造 URL（无效则直接判定失败并调度下一次退避）；
  - 使用 `AbortController` + `5_000ms` 超时发起 `GET`（`credentials: "omit"`, `cache: "no-store"`），仅当 `response.ok` 且解析 JSON 满足 `body?.status === "ok"` 判定健康；
  - **健康**：停止探活循环、设 `healthProbeStatus: "ready"`, `nextHealthProbeDelayMs: null`、toast `A1081`、调 `Networks_Manager.manualReconnect()`，返回 `true`；
  - **未就绪/失败**：若探活仍处于激活态（`generation === _healthProbeGeneration && _isHealthProbeActive`），若是用户手动触发（`isManual === true`）轻 toast `A1080`；若当前后台隐藏设 `healthProbeStatus: "pausedHidden"`, `nextHealthProbeDelayMs: null`；否则递增 `_healthProbeAttempt` 并按抖动退避调度下一次探测（更新 `healthProbeStatus: "probing"`, `nextHealthProbeDelayMs: delayMs`），返回 `false`。
- `_onGameHiddenForHealthProbe()`：若 `_isHealthProbeActive`，取消待触发定时器并设 `healthProbeStatus: "pausedHidden"`, `nextHealthProbeDelayMs: null`（不中止已在飞请求，即使完成也可通过代数检查）。
- `_onGameShownForHealthProbe()`：若 `_isHealthProbeActive` 且无在飞请求，立即触发一次探测。
- `resetForTest()`（[L363](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L363)）：调用 `_stopServerHealthProbe({ resetStoreStatus : false })` 并还原 `_healthProbeRuntimeAdapter = _defaultHealthProbeRuntimeAdapter`。

> [!NOTE]
> **对 `AuthController` 与 `Logout` 竞态的核验**：停机排空期间服务端 `NetService.executeShutdownAsync` 仅关闭 WS 连接调用 `updateOnLogout(onlineTime)`，**不会**撤销 DB `UserSession`；同时客户端 `_onNotifyNetworkDisconnected`（[Users_Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L990-L993)）仅设 `isLoggedIn = false`，保留 `_activeSessionToken`。因此 `/healthz` 返回 `200 ok` 后 `manualReconnect()` 建连，紧接着 `_onNotifyNetworkConnected` 触发 `attemptAutoRelogin()` 即可无感恢复登录与战局同步。

---

## 6. 测试矩阵、防回退守卫与常见踩坑清单

### 6.1 服务端与客户端测试矩阵

| 仓 | 测试文件 | 覆盖重点 |
| :-: | :--- | :--- |
| Server | [AuthFlowAndRevocationTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/AuthFlowAndRevocationTests.cs) | 1. 更新 4 条既有 `SelfRequest` 断言：`SetPassword`（L237）→ `PasswordChanged`、`CompleteAccount`（L284）→ `AccountCompleted`、`ResetPasswordWithEmail`（L359）→ `PasswordChanged`、`GmSetUserPassword`（L390）→ `PasswordChanged`（L198、L436 主动登出回复维持 `SelfRequest`）；<br>2. 新增 `GmSetUserPrivilege_Ban_RevokesAllSessionsAndKicksAllWithAccountBanned`（含封禁后旧 Token 登录返回 `ExeUserLoginBySessionToken_0002`）；<br>3. 新增 `Logout_SameSessionIdKicksSiblingConnectionsAndKeepsOtherDevices`（验证同 `sid1` 的 `cA2` 收到 `SessionRevoked`、不同 `sid2` 的 `cB` 不受影响、在线时长结算仅在用户全连接清空时触发）；<br>4. 新增 `UserConnectionMap_RemoveUserConnectionsBySessionId_BoundaryCases`（空用户、不匹配 `sessionId`、部分移除保留 `startTimestamp`、全部移除返回 `startTimestamp`）。 |
| Server | 全量 `dotnet test` | 确保 `GracefulShutdownTests.cs`、`HttpBootstrapAndConfigTests.cs`、`NetEndpointAndStartupTests.cs` 等全绿。 |
| Client | `tests/session-logout-and-disconnect-recovery.test.mjs`（新建） | 1. 全部 7 种 `LogoutTypeId` 精确 Toast（`A0005` / `A0006` / `A0013` / `A1075`–`A1078`）；<br>2. `AccountBanned` 无条件清 `SavedSessionToken` + `SavedSessionAccount`；<br>3. `PasswordChanged` / `AccountCompleted` / `SessionRevoked` 在 `localStorage === activeToken` 时清理、在 `localStorage === newerToken` 时**保留不误杀**；<br>4. `AccountCompleted` 同步清理 `SilentLoginToken`；<br>5. `LoginCollision` / `NetworkFailure` / `SelfRequest` 推送分支保留 `SavedSessionToken`；<br>6. `AppCore._onMsgUserLogout` 在 `Users_Model.updateOnMsgUserLogout()` **之前**完成 Token 比对清理且 `AuthControllerSnapshot.hasSavedSession` 同步准确；<br>7. `MsgCommonServerDisconnect` 探活状态机：退避序列 `5s→10s→15s→30s` + `±15%` 抖动、单飞合并、`503`/网络错误/超时（`AbortError`）/畸形 JSON 安全继续退避、`GameHidden` 暂停、`GameShown` 立即探测、手动触发仍在维护仅 toast `A1080`、恢复 `200 {"status":"ok"}` toast `A1081` + `manualReconnect()` + `NetworkConnected` 自动停探活并触发 `attemptAutoRelogin()`、`resetForTest()` 完全清理。 |
| Client | `tests/network-lang-store.test.mjs`（扩展） | 验证 `disconnectReason` / `healthProbeStatus` / `nextHealthProbeDelayMs` 默认值、语义变更去重与 `reset()`。 |
| Client | `tests/ws-rpc-manager.test.mjs`（扩展） | 验证 `MsgCommonServerDisconnect` 置 `disconnectReason: "serverMaintenance"` + `canAutoReconnect: false`、`manualReconnect()` 在已连态返回 `false` / 断开态重置计数并重连、`onOpen` 重置 `disconnectReason` 与探活状态、Push 监听器仍保持 **`23` 文件 / `97` 条唯一 Push**。 |
| Client | `tests/auth-controller.test.mjs`（扩展） | 验证收到强制登出原因后 `AuthController` 快照 `hasSavedSession` / `savedAccount` 与 `LocalData_Storage` 一致。 |
| Client | `tests/app-core-bootstrap.test.mjs`（扩展） | 验证 `resetForTest()` 清理探活定时器与适配器，重复 `bootstrap()` 不泄漏 `GameHidden`/`GameShown` 监听。 |

### 6.2 静态守卫与构建校验

1. `npm run check`（`tsc --noEmit`）零报错。
2. `node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/constant-map-inlining.test.mjs tests/infra-egret-boundary.test.mjs tests/domain-read-models-lifecycle.test.mjs` 全绿（复核 `DomainReadModelRegistry` = `84` 项）。
3. `npm test` 全量客户端单测通过。
4. `npm run build` 成功，验证 `inlineConstantMapsPlugin` 将新增 `A1075`–`A1081` / `B1570`–`B1571` 全部静态内联且零违例。

### 6.3 常见踩坑清单（7 条）

1. **客户端 `const enum LogoutTypeId` 数值漂移**：必须显式写成 `= 0` .. `= 6`，避免未来删改顺序与服务端 `int` 错位。
2. **`_activeSessionToken` 被提前清空导致比对失效**：`cleanupLocalTokensForLogoutReason()` **必须**在 `Users_Model.updateOnMsgUserLogout()` 清空内存字段之前执行；`AppCore` 监听注册（L229）早于 `Users_Model.init()`（L280），刚好满足此不变量，切勿随意调换。
3. **封禁先踢人后撤 DB 会话的竞态**：`NmhGmSetUserPrivilege.cs` 必须先 `await StoreForUserSession.revokeAllSessionsForUserAsync(targetUserId)` 再发响应/踢人。
4. **`NmhUserLogout` 漏算在线时长**：如果 requester 自己离开时还有兄弟连接 `cB` 在线，第一次 `deleteFromUserConnection` 返回 `endedSessionStartTimestamp = null`；后续 `deleteUserConnectionsBySessionId` 把 `cB` 也移空后才会返回起始时间戳，必须用 `endedSessionStartTimestamp ??= siblingEndedStartTimestamp` 合并。
5. **后台切页签时探活空转或重复触发**：`GameHidden` 仅取消待触发定时器并切 `pausedHidden`，`GameShown` 需先判断 `_isHealthProbeActive && _healthProbeInFlight == null` 再立即探一次，避免叠加并发。
6. **`inlineConstantMaps.ts` 禁止别名/动态引用 `Lang_TextType.TextType`**：`Users_Model.ts` 与 `AppCore.ts` 所有新文本 ID 均须写完整的 `Lang_TextType.TextType.A1075` 等 3 段式静态访问。
7. **`langTextGenerator` 输出勿手改 & `CommonText.ts` 勿全读**：必须用 `cmd /c publish.bat` 重新生成，且切记不要修改 `src/lang/TextType.ts` 或 `src/lang/CommonText.{0,1,2}.json`。

---

## 7. 分阶段实施路线与本地 `Twgs.MainServer` + 真实 Chrome 3 场景 E2E 验收方案

### Phase 1：`TinyWarsExternals` 文案生成与校验
1. 定点编辑 `../TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts`（追加 `A1075`–`A1083` 与 `B1570`–`B1571`）。
2. 在 `../TinyWarsExternals/utils/langTextGenerator` 运行 `cmd /c publish.bat`，校验 `TinyWarsClientInVite/src/lang/TextType.ts` 与 `src/lang/CommonText.{0,1,2}.json` 正确生成三语文本。

### Phase 2：`TinyWarsGameServerCs` 改动与单测
1. 修改 `Constants.cs`、`UserConnectionMap.cs`、`INetService.cs`、`NetService.cs`、`NmhUserLogout.cs`、`NmhGmSetUserPrivilege.cs`、`NmhGmSetUserPassword.cs`、`NmhUserSetPassword.cs`、`GrainUser.cs`。
2. 适配 `AuthTestHarness.cs` 与 `AuthFlowAndRevocationTests.cs`，补充封禁全会话撤销、同 `sessionId` 登出联动及 `UserConnectionMap` 边界测试。
3. 运行 `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` 与 `dotnet test Twgs.MainServer.Tests/Twgs.MainServer.Tests.csproj --no-restore`。

### Phase 3：`TinyWarsClientInVite` Core 改动、单测、守卫与构建
1. 修改 `src/users/Constants.ts`、`src/users/Model.ts`、`src/appSessions/NetworkStore.ts`、`src/networks/Manager.ts`、`src/appSessions/AppCore.ts`。
2. 新建 `tests/session-logout-and-disconnect-recovery.test.mjs`，扩展 4 份既有单测。
3. 运行 `npm run check`、`npm test`、`npm run build`，核验全部静态守卫与常量内联无报错。

### Phase 4：本地 `Twgs.MainServer` + 真实 Chrome（`chrome-devtools-local` MCP）3 场景 E2E 与文档回写
使用 `chrome-devtools-local` MCP（连接 `http://127.0.0.1:9222`），分别在 **`vite dev`** 与 **`vite preview`** 下联调真实本地 `Twgs.MainServer` 验证以下 3 个场景：

1. **场景 1（同 `sessionId` 双 Tab 登出联动）**：Tab A 勾选记住登录并进入大厅 → 新开 Tab B 使用同一持久 `SavedSessionToken` 自动/一键登录进入大厅 → 在 Tab A 点击退出登录 → 验证 Tab A 提示 `A0005`（已退出）、Tab B 立即收到 `SessionRevoked` 推送并提示 `A1078`（会话已失效）跳回登录页，且两页刷新后均无失效“已记住会话”残留。
2. **场景 2（GM 封禁与改密精准提示 + DB 会话撤销）**：管理员通过管理面板（或对应测试 RPC）封禁在线测试账号 → 验证目标页面提示 `A1075`（账号已被封禁）、本地 `SavedSessionToken` 被清空，检查/验证解封后原 Token 无法再登录；恢复测试账号后验证修改密码踢出另一设备/连接时提示 `A1076`（密码已修改），且发起改密页保存的新 Token 不被误删。
3. **场景 3（`MsgCommonServerDisconnect` 停服 → `/healthz` 手动探活与重启自动恢复）**：在线停留在登录态大厅 → 优雅停止本地 `Twgs.MainServer` → 验证弹出维护确认框（标题 `B0025`、正文 `A1079`、按钮“立即重连”/`B1570` 与“稍候”/`B1571`）且后台发出 `GET /healthz` 探针 → 停服期间点击“立即重连”验证仅轻提示 `A1080` 且不重复弹窗 → 重新启动 `Twgs.MainServer` → 验证下一次 `/healthz` 返回 `200 {"status":"ok"}` 后提示 `A1081`、自动重连 WS 并经 `attemptAutoRelogin()` 无感恢复登录态大厅，控制台零未捕获异常。

完成验收后将实测命令输出、构建体积及 3 场景 E2E 结果回写至 §8。

---

## 8. 验收结果记录（2026-12-30）

- **三仓提交基线**：
  - `TinyWarsExternals`（`refactor_for_ui`）：`bb8e78ed2`（Phase 1：在 `langTextGenerator/src/CommonText.ts` 新增 11 条三语文案 `A1075`–`A1083` 与 `B1570`–`B1571`）。
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`c1e2cc05`（Phase 2：`LogoutTypeId` 扩至 `0`–`6`、GM 封禁 `revokeAllSessionsForUserAsync`、`UserConnectionMap.removeUserConnectionsBySessionId`、主动登出同 `sessionId` 兄弟连接 `SessionRevoked` 联动踢出及单测）。
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`c999a502`（Phase 1 自动生成 `TextType.ts` 与 `CommonText.{0,1,2}.json`）、`9a1b13c5`（Phase 3：`LogoutTypeId` 显式 `0`–`6`、`cleanupLocalTokensForLogoutReason`、`NetworkStore` 断连/探活状态、`Networks_Manager.manualReconnect`、`AppCore` `/healthz` 单飞退避恢复与维护确认框及单测），以及本次 Phase 4（修复 `AppCore.ts:161` `brace-style` lint、修复真实 Chrome 联调捕获的跨 Tab `localStorage` TOCTOU 竞态、补充单测与本验收记录）。
- **Phase 1（`TinyWarsExternals` & 客户端多语言产物）**：
  - 校验 `src/lang/TextType.ts`（`A1075`–`A1083` = `1075`–`1083`、`B1570`–`B1571` = `2670`–`2671`）与 `src/lang/CommonText.{0,1,2}.json` 全部 11 条中/英/西三语文案均与 §3.1 逐字一致。
- **Phase 2（`TinyWarsGameServerCs` 构建与测试）**：
  - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`（`0` 警告，`0` 错误，`24.90s`）。
  - 全量 `dotnet test Twgs.MainServer.Tests/Twgs.MainServer.Tests.csproj --no-build --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`，**174 / 174** 通过（`0` 失败，`0` 跳过，`10s`）。
  - 定向过滤 `AuthFlowAndRevocation|GracefulShutdown|HttpBootstrapAndConfig`：exit `0`，**24 / 24** 通过（`0` 失败，`0` 跳过，`1s`）。
- **Phase 4 真实浏览器联调捕获并修复的问题（2 项）**：
  1. **`src/appSessions/AppCore.ts:161` ESLint `brace-style`**：将单行箭头块展开为多行（修复后 Phase 3–4 涉及的 5 个修改文件 ESLint 均 `0` 错误 `0` 警告；另注 `src/users/Constants.ts` 中 `Common` 枚举第 7/8/11 行的 3 处 `@typescript-eslint/no-duplicate-enum-values` 为既有历史问题，未改动）。
  2. **跨 Tab `localStorage` TOCTOU 竞态（`vite preview` 场景 2b 捕获）**：Tab 1（后台改密发起页）写入新 `tokenAfter` 与 Tab 2（前台被踢兄弟页）基于 Chromium 异步镜像读取旧 `tokenBefore` 后执行 `removeItem` 落在同一毫秒（`wall=1798610829969`），导致旧镜像误删刚写入的新 `SavedSessionToken`。修复：`src/localData/Storage.ts` 导出 `getSavedSessionTokenStorageKey()` / `getSavedSessionAccountStorageKey()`；`src/users/Model.ts` 在 `updateOnMsgUserSetPassword` 与 `updateOnMsgUserCompleteAccount` 写入新持久会话时启用 2 秒自过期 `storage` 事件保护器 `_persistAndGuardRotatedSavedSession()`（仅在仍处于同一持久登录态、开启记住登录且 `newValue` 为空时恢复被误删的 Token/账号，并在 `setActiveSession`/`clearActiveSession`/`updateOnMsgUserLogout`/关闭记住登录/超时时立即撤防）；在 `tests/session-logout-and-disconnect-recovery.test.mjs` 新增覆盖恢复、非空覆盖不误拦与撤防边界的单元测试。
- **Phase 3 终态验证（`TinyWarsClientInVite`）**：
  - `npx eslint src/localData/Storage.ts src/users/Model.ts src/appSessions/AppCore.ts src/appSessions/NetworkStore.ts src/networks/Manager.ts`：exit `0`（`0` 错误，`0` 警告）。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` 错误）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`10.27s`）。
  - 定向守卫与新增单测（`internal-modules`、`constant-map-inlining`、`infra-egret-boundary`、`domain-read-models-lifecycle`、`ws-rpc-manager`、`session-logout-and-disconnect-recovery`）：exit `0`，**65 / 65** 通过（`45.61s`）；关键红线：`DomainReadModelRegistry` = **`84`**、客户端 Push 监听 = **`23` 文件 / `97` 条唯一消息**。
  - 全量 `npm test`：exit `0`，**1003 / 1003** 通过（`0` 失败，`0` 跳过，`166.63s`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3232` modules，`2.50s`）；产物：`rolldown-runtime-XKyaHtl9.js` `726 B`、`index-xZQrdXl_.js` `4,194 B`、`board-Da1XbZ9p.js` `511,621 B`、`legacy-v4PWciyH.js` `2,710,448 B`、`core-vPdl1zgv.js` `4,969,910 B`、`AllSkins-BTNAzpvL.json` `1,777,549 B`。
  - `dist/` 常量内联校验：`coreFile core-vPdl1zgv.js unInlinedTextTypeHits 0 []`。
- **Phase 4 真实 Chrome（`chrome-devtools-local` MCP）3 场景 E2E**（本地 `Twgs.MainServer` `DevelopmentA` `http://127.0.0.1:4000` + MySQL `3306`；隔离测试账号 `p0d6b1_admin`/`p0d6b1_user1`，仅通过 `navigate_page.initScript` 在浏览器内存重定向 `ws_legacy.tinywars.online`，零源码改动、零 Token/密码落盘）：
  - **`vite dev`（`5175`，中文 locale `0`）**：
    1. **同 `sessionId` 双 Tab 登出联动**：Tab A 记密登录进大厅 → 同上下文 Tab B 使用同一 `SavedSessionToken` 登录进大厅 → Tab A `logout()` 返回 reason `0` 并提示 `A0005`（`您已成功退出登陆，欢迎再次进入游戏。`）→ Tab B 立即收到 reason `6`（`SessionRevoked`）并提示 `A1078`（`当前登录会话已失效，请重新登录。`，截图确认）跳回登录页；两页刷新均无失效“已记住会话”残留；MySQL `UserSession` 为 `0`；`0` 控制台错误。
    2. **GM 封禁撤会话 + 改密防误杀**：管理员封禁 `p0d6b1_user1` 后目标端立即收到 reason `3`（`AccountBanned`）并提示 `A1075`（`您的账号已被封禁，已自动下线。`，截图确认）、清空本地 `SavedSessionToken`/`SavedSessionAccount`/`hasSavedSession=false`，MySQL `UserSession` 从 `1` 归 `0`；解封后重放旧 Token 返回 `18475`（`ExeUserLoginBySessionToken_0002`）。改密测试中，发起页保留新 43 字符 Token 且与活跃会话一致；同浏览器兄弟页收到 reason `4`（`PasswordChanged`）提示 `A1076`（`账号密码已修改，请重新登录。`，截图确认）且未删除新 Token；另一隔离设备页收到 reason `4` 提示 `A1076` 并清空自身失效 Token；`0` 控制台错误。
    3. **`MsgCommonServerDisconnect` 优雅停服 → `/healthz` 退避与重启自动恢复**：经 Win32 `CTRL_BREAK_EVENT` 优雅停服（日志确认 `[StopAsync] Start!`、`Draining 2 active WebSocket connection(s).`、`Completed. RemainingConnections=0`）→ 弹出维护确认框（标题 `B0025` `连接已断开`、正文 `A1079`、按钮 `B1570` `立即重连` / `B1571` `稍候`，截图确认）并按 `5s → 10s → 15s → 30s ±15%` 退避探活；按 `j` 触发手动立即重连（确认框关闭且不重复弹出）；重启 `Twgs.MainServer` 后下一次 `/healthz` 返回 `200 {"status":"ok"}`，提示 `A1081`（`服务器已恢复，正在自动重连……`）与 `A0007`（`已成功连接服务器。`），自动重连并经 `attemptAutoRelogin()` 无感恢复登录态大厅（后台管理员标签页亦自动恢复）；仅存在停服窗口预期的 `net::ERR_CONNECTION_REFUSED`，`0` 应用侧错误。
  - **`vite preview`（`4173`，英文 locale `1`，全真实 `<canvas>` UI 点击/输入，加载终态产物 `core-vPdl1zgv.js`）**：
    1. **同 `sessionId` 双 Tab 登出联动**：Tab A 经 UI 登录后 Tab B 免密一键登录 → Tab A 经设置面板登出提示 `Logout successfully.`（`A0005`，截图确认）→ Tab B 立即提示 `Your login session has been revoked. Please log in again.`（`A1078`，截图确认）并跳回登录页，刷新后无失效会话残留，`0` 控制台错误。
    2. **GM 封禁 + 改密跨进程 TOCTOU 保护复验**：管理员封禁后目标端提示 `Your account has been banned. You have been logged out.`（`A1075`，截图确认），本地 Token 清空、MySQL `UserSession` 归 `0`；解封后写回旧 Token 刷新并一键登录被拒绝且自动清理。双 Tab 改密复验中，被动 `Storage`  spy 记录到 `wall=1798611331502` Tab 1 写入新 Token 与 Tab 2 同毫秒旧镜像 `removeItem` 误删后，`+2ms`（`1798611331504`）与 `+3ms`（`1798611331505`）保护器自动恢复 `SavedSessionToken`（`43` 字符且 `!== tokenBefore`）与 `SavedSessionAccount`（`p0d6b1_user1`），Tab 2 提示 `Your password has been changed. Please log in again.`（`A1076`，截图确认）并跳回登录页；`0` 控制台错误。
    3. **`MsgCommonServerDisconnect` 优雅停服 → `/healthz` 手动 `A1080` → 重启 `A1081` 自动恢复**：优雅停服（WS close `code: 1000, wasClean: true`，日志确认 `Draining 1 active WebSocket connection(s).` / `RemainingConnections=0`）→ 弹出英文维护确认框（`Disconnected` / `A1079` / `Reconnect` / `Wait`，截图确认）→ 自动探活失败后按 `j` 触发手动重连，截图确认提示 `The server is still under maintenance. Please try again later.`（`A1080`）且确认框不重复弹出 → 重启服务端后 `/healthz` 返回 `200 {"status":"ok"}`，`+6ms` 创建并打开新 WS，截图确认同时提示 `Server is back online. Reconnecting...`（`A1081`）与 `Connected to server successfully.`（`A0007`），无感保持登录态大厅；仅存在停服窗口预期的 3 次 `net::ERR_CONNECTION_REFUSED`，`0` 应用侧错误。
- **清理确认**：
  - 已关闭全部临时 Chrome 标签页（仅保留预存标签页 `4`）；已停止 `Twgs.MainServer`、`vite dev`（`5175`）与 `vite preview`（`4173`）并确认 `4000`/`11111`/`30001`/`5175`/`4173` 全部释放（预存 `3306`/`9222` 保持正常）。
  - 已删除临时 MySQL 测试账号与关联会话（`remainingTempUsers=0`，`intactSeedAccounts=6` 即 `babygogogo` 与 `babytest1..5` 完好）。
  - 已清空任务 scratch 临时目录（`scratchRemaining=0`），三仓无临时文件、未改动根 `README.md`。
