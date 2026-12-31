# Phase 0D-6e：热配置重载与维护公告、长连接 Session 续期与 IPv6 列宽、React 切片错误告警、服务端 Push/校验修复与剩余交互限流设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0D-6e**（双仓联动：`TinyWarsGameServerCs` + `TinyWarsClientInVite`；**零** `TinyWarsExternals` / **零** `CommonProto.proto` / **零** `CommonProto.dll` / **零** `ErrorCodeGenerator` / **零** `langTextGenerator` / **零** `TextType.ts` / **零** `CommonText.{0,1,2}.json` / **零** `.exml` / **零** `AllSkins.json` / **零** `default.res.json` / **零** `index.html` / **零** `package.json` / **零** `tsconfig.json` / **零** `eslint.config.ts` / **零** `vite.config.ts` / **零** `GamePanels_Manager.ts` / **零** 三份 Barrel 改动 / **零** Legacy 业务面板改动 / **零** Orleans Grain 接口签名变动；**仅 1 项**启动期平滑列扩容 `ALTER TABLE User MODIFY COLUMN lastLoginIp VARCHAR(45)`）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-31 `/grill-me` 5 项核心决策已全部锁定为 **`1C / 2A / 3A / 4A / 5A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（`TinyWarsGameServerCs` `refactor_for_ui`：`eed41659` + `be3931e1`；`TinyWarsClientInVite` `refactor_for_ui_2`：`6d4fe3a5` + `de71e66d` + 本次 Phase 4 验收回写；`TinyWarsExternals` `refactor_for_ui`：`4ec80997e` 零改动；详见 §8.4）。
>
> **前置基线**：`0A`～`0E-4g`、`0D-1`～`0D-6d` 已全部完成（三仓工作区均干净）：
> - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`78c97a01`
> - `TinyWarsGameServerCs`（`refactor_for_ui`）：`50328c55`
> - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`
>
> **后续关联路线**：完成本单 Phase 1–4 并通过双仓全部门禁与真机 E2E 验收后，即可直接执行 `npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react`，按 [phase0e4d §6.3](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0e4d-proxy-rpc-options-lazy-bridge-fallback-and-sourcemaps.md#L444-L457) 配齐 `tsconfig.react.json`、`eslint-plugin-react-hooks`、`vendor-react` 分包与 Vitest 双轨测试，并在届时起草 Design Token & UI 契约文档，启动 **React-First 最小壳 + 登录 / 大厅 / 设置** 首批垂直切片迁移。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（7 项）

基于 `TinyWarsClientInVite`（`78c97a01`）与 `TinyWarsGameServerCs`（`50328c55`）当前源码实测，在执行 `npm install react` 并进入首批 React 切片灰度前，仍存在以下 7 项零 Proto 的高价值缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **`DisabledReactSlices` / `MinClientVersion` 运行期不可热重载，且 `/api/bootstrap` 缺维护公告** | [ServerConfiguration.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs#L1-L26)；[ServerConfigurationManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfigurationManager.cs#L46-L61) 仅构造时解析一次配置；[HttpBootstrapAndConfigService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L29-L38), [L74-L78](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L74-L78), [L196-L205](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L196-L205) 将 `MinClientVersion` 与 `DisabledReactSlices` 固化在 `readonly` 字段，且无维护公告字段 | 紧急止血关闭某个 React 切片时必须重启游戏服踢掉全部在线 WS 连接；WS 维护或停服前无法在登录前展示友好公告（旧 `Broadcast` 仅登录后经 WS 推送）。 |
| 2 | **长连接 Session 无在线滑动续期** | [StoreForUserSession.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUserSession.cs#L38-L42), [L123-L147](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUserSession.cs#L123-L147) 仅在 `MsgUserLoginBySessionToken` 重连时调用 `validateAndTouchSessionAsync()`；[NmhCommonHeartbeat.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/misc/NmhCommonHeartbeat.cs#L12-L34) 与 [UserSessionCleanupHostedService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Helpers/UserSessionCleanupHostedService.cs#L1-L43) 均不续期在线活跃会话 | 玩家长时间停留 SPA 标签页（尤其 24h 临时/游客会话），后台清理任务删掉过期行后，下次网络瞬断自动重连会直接失败并退回登录页。 |
| 3 | **`User.lastLoginIp` 列宽仅 `VARCHAR(30)`** | [StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L62) 建表 DDL 为 `VARCHAR(30)`；[L756](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L756), [L826](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L826) 未做长度截断兜底；[L189-L212](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L189-L212) 已有 `ensurePasswordColumnCapacityAsync()` 平滑扩容范式 | 线上已启用 Cloudflare `TrustedProxyCidrs`，真实 IPv6 最长 45 字符，会在登录写库时触发截断或 SQL 异常。 |
| 4 | **`/api/client-error` 缺 `reactSlice` / `uiMode`，Discord 告警遗漏 `ComponentStack`** | [ClientErrorReporter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/ClientErrorReporter.ts#L28-L54), [L360-L390](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/ClientErrorReporter.ts#L360-L390) 无 `reactSlice` / `uiMode` 字段；[ClientErrorReportPayload.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportPayload.cs#L3-L53) 的 `DiscordAlertItem` 省略了 `ComponentStack`；[ClientErrorReportService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L406-L428), [L503-L548](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L503-L548) 的 Discord embed 不含组件栈与切片归属 | 混跑灰度期间收到告警无法第一时间判定崩在 React 还是 Legacy 侧，也无法直接定位到应加入 `DisabledReactSlices` 的 `sliceId`。 |
| 5 | **4 组服务端 Push / 广播缺陷** | ① [GrainMpwManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwManager.cs#L138-L165)：L154 `createAtwAndBroadcast()` 误调 `msgData.setMmrRoomId(...)`（[CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L6093-L6107) L6102 已定义 `atrRoomId = 8`）；② 5 个房型 `exeGmDelete*Room`（[GrainMcrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMcrRoom.cs#L448-L460)、[GrainCcrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainCcrRoom.cs#L449-L460)、[GrainMfrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMfrRoom.cs#L452-L464)、[GrainMrrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMrrRoom.cs#L328-L340)、[GrainMmrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMmrRoom.cs#L328-L340)）删房后仅回复 GM 未推送房内玩家；③ 3 个匹配房 Ban 阶段超时切选 CO 阶段（[GrainAtrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainAtrRoom.cs#L88-L105)、[GrainMrrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMrrRoom.cs#L84-L103)、[GrainMmrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMmrRoom.cs#L84-L103)）未推送脱敏后的 `Msg*GetRoomPublicInfo`；④ [GrainAutoTourney.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs#L554-L611) 的 `exeAtSetBootTimer` 与 `exeAtSetName` 漏调 `_broadcastMsgAtGetTourneyInfo()` | React 页面长驻依赖 `ReadResource` / Store 增量推送，上述笔误或漏推会直接导致页面卡在过期状态或无法感知房间已被 GM 删除/阶段已切换。 |
| 6 | **设置写入缺服务端范围校验、冗余写库与错位错误码** | [NmhUserSetSettings.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserSetSettings.cs#L38-L64) 未校验 `UnitAndTileTextureVersion`、`UnitMoveAniSpeedMultiplierPct`、`OpacitySettings`（既有 `ServerErrorCode.MsgUserSetSettings0002` 未被使用，见 [ServerErrorCode.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Helpers/ServerErrorCode.cs#L18100-L18102)）；[GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L510-L518) 的 `CanAcceptNotFollowingMessages` 与 `UnitMoveAniSpeedMultiplierPct` 未判等即置 `isNeedPersist = true`；[ServerConfigurationManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfigurationManager.cs#L53-L56) 错用 `GameConfiguration_GetDefaultWeatherType_0000..0002`（应为既有 `Program_CreateSilo_0000..0003`）；[GrainAutoTourney.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs#L345-L347) 重复使用 `_0002/_0003/_0004`（既有 `_0005/_0006/_0007` 空闲，见 [ServerErrorCode.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Helpers/ServerErrorCode.cs#L7767-L7772)） | 异常客户端可写入非法倍率/透明度；无变更设置提交触发冗余持久化；报错排查时错误码语义误导。 |
| 7 | **剩余 21 个高频交互接口限流仍锁 `(2, 1)`** | [NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs)：L32、L62–63、L66、L78、L101、L113–115、L152、L158、L187、L205、L217、L223、L259、L336–338、L340–341 共 21 个交互接口均为 `(2, 1)` | 战局标点、肉鸽商店连买/刷新、评分、AI 槽/Ban 图/Ban CO、图管标签开关在 React 一键交互下极易触发 `Common_RequestTooFrequent`。 |

### 1.2 已锁定决策表（2026-12-31，`1C / 2A / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：文档结构与本轮交付边界** | **方案 C** | 仅产出本 `phase0d6e` 双仓零 Proto 施工文档；Design Token & UI 契约延后至 `npm install react` 时起草；本轮仅落盘文档、零源码修改。 |
| **决策 2：热配置重载与 `/api/bootstrap` 维护公告** | **方案 A** | `ServerConfigurationManager` 监听 `IConfiguration` 重载令牌原子刷新热配置子集（`DisabledReactSlices` / `MinClientVersion` / `MaintenanceNotice`），非法重载记告警并保留旧快照；`/api/bootstrap` 保持 `schemaVersion: 1` 与 `503` 排水行为不变，200 JSON 向后兼容增可选三语 `maintenanceNotice`（`{ messageZh, messageEn, messageEs, estimatedEndTimestamp } \| null`）并同步至前端 `NetworkStore`（`selectMaintenanceNoticeText` 按 `current → en → zh → 首个非空` 兜底）。 |
| **决策 3：长连接 Session 滑动续期与 IPv6 列宽** | **方案 A** | `UserSessionCleanupHostedService` 每 15 分钟从 `INetService.getActiveSessionIds()` 收集在线活跃 `sessionId`，按 200 条分片执行单条条件 `UPDATE`（单会话 1 小时节流、严守 `absExpireTime` 上限且不复活已过期/已撤销会话；零点先续期再清理）；`StoreForUser` 启动平滑扩容 `lastLoginIp` 至 `VARCHAR(45)`（同步建表 DDL 与写前截断兜底）。 |
| **决策 4：`/api/client-error` `reactSlice` / `uiMode` 与 Discord 组件栈告警** | **方案 A** | 保持 `schemaVersion: 1`，前后端向后兼容增可选 `reactSlice`（≤64 字符）与 `uiMode`（`"react" \| "hybrid" \| "legacy"`），客户端自动推断并支持 `ClientErrorReportExtra` 覆盖；服务端 JSONL 与 Discord 告警均输出 `reactSlice` / `uiMode`，Discord 告警在 `ComponentStack` 非空时追加截断摘要（前 4 行 / ≤350 字符），严格维持 IP 脱敏与签名去重。 |
| **决策 5：服务端 Push 修复、设置校验/错位错误码与剩余限流范围** | **方案 A** | 全量纳入零 `TinyWarsExternals` 改动收口：4 组 Push 修复 + `NmhUserSetSettings` 范围校验（复用 `MsgUserSetSettings0002`）与 `GrainUser` 冗余写库修复 + `ServerConfigurationManager`/`GrainAutoTourney` 错位错误码修正 + 放宽剩余 21 个高频交互限流（高危防刷接口不动）。 |

### 1.3 明确非目标与红线

- **零** `TinyWarsExternals`、`CommonProto.proto`、`CommonProto.dll`、`ErrorCodeGenerator`、`src/proto/schema/`、`langTextGenerator`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json`、`.exml`、`AllSkins.json`、`default.res.json`、`index.html`、`package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts`、`src/gamePanels/Manager.ts`、根 `README.md` 改动。
- **零**三份 Barrel 改动（`src/internal.ts` L1–795、`src/internalBoard.ts`、`src/internalLegacy.ts` 导出清单与顺序严格不变）；**零** Legacy 业务面板改动；**零** Orleans Grain 接口签名变动。
- **唯一允许的 DB DDL**：`StoreForUser.init()` 内幂等 `ALTER TABLE User MODIFY COLUMN lastLoginIp VARCHAR(45) CHARACTER SET utf8mb4 NOT NULL DEFAULT ''`（与既有 `ensurePasswordColumnCapacityAsync()` 完全同构；零新建表、零新建索引）。
- **严禁触碰** `Twgs.MainServer.Tests/` 中另外 7 个无关 `INetService` 测试替身（`BatchRpcAndIndexTests`、`BlobChunkSyncAndLimiterTests`、`CatalogSyncAndReadonlyLimiterTests`、`ChatIncrementalSyncTests`、`LobbyBadgeAggregatorTests`、`NetPreRpcFixesPhase2Tests`、`WsRpcMigrationPhase2Tests`），必须通过 C# 默认接口方法保持完全向后兼容。
- **严格保持客户端既有指标**：
  - `AppSessions_DomainReadModelRegistry` 注册总数 = **`84` 项**；
  - `KnownPanelOpenDataMap` = **`134` 项**；
  - 客户端 Push 监听器 = **`23` 文件 / `97` 条唯一消息**；
  - `CommonBlockPanel` AST 白名单 = **`8` 文件**；
  - `LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` AST 引用。
- **不新增** `react-design-tokens-and-ui-contract.md`（延后至 `npm install react` 时起草）；**不安装**任何新 npm / NuGet 包，不新增 `src/react/**`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 双仓受影响文件精确审计表、Tri-barrel/TDZ 核验、目标架构图与关键时序图

### 2.1 双仓受影响文件精确审计表

#### A. 服务端生产文件（`TinyWarsGameServerCs`，19 个，均为小幅局部改造）

| 领域 | 文件路径 | 主要职责变化 |
| :--- | :--- | :--- |
| 热配置 & 维护公告 | [Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs#L1-L26) | 新增 `MaintenanceNoticeConfiguration` 类、`ServerConfiguration.MaintenanceNotice` 属性及不可变记录 `HotRuntimeConfiguration` |
| | [Twgs.Common/src/ServerConfigurations/ServerConfigurationManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfigurationManager.cs#L8-L117) | `IServerConfigurationManager` 增带默认实现的 `getHotConfiguration()`；构造修错位错误码为 `Program_CreateSilo_0000..0003`；监听 `ChangeToken.OnChange` 原子热刷新 `_hotConfiguration`（异常/非法保留旧快照）；`StopAsync` 释放订阅 |
| | [Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L29-L210) | 持有 `_configurationManager` 每请求读取 `getHotConfiguration()`；`BootstrapPayload` 保持 `SchemaVersion: 1` 新增 `MaintenanceNoticePayload? MaintenanceNotice`；新增 `normalizeMaintenanceNotice()` 并复用 `normalizeDisabledReactSlices()` |
| Session 续期 & IPv6 | [Twgs.Common/src/Net/INetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/INetService.cs#L1-L47) | 新增带默认实现 `public long[] getActiveSessionIds() => [];` |
| | [Twgs.Common/src/Net/UserConnectionMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/UserConnectionMap.cs#L75-L160) | 新增线程安全 `getActiveSessionIds()`，在 `_lock` 下返回 `_connectionToSessionId.Values` 去重快照 |
| | [Twgs.MainServer/src/Net/NetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs#L745-L760) | 实现 `getActiveSessionIds()` 委托 `_userConnectionMap.getActiveSessionIds()` |
| | [Twgs.Common/src/Stores/StoreForUserSession.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUserSession.cs#L22-L43), [L270-L323](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUserSession.cs#L270-L323) | 新增 `ActiveSessionTouchThrottleSeconds = 3600u`、`ActiveSessionTouchBatchSize = 200`；`IUserSessionRepository` 增 `touchActiveSessionsByIdsAsync`；公开 `touchActiveSessionsAsync` 分批条件 `UPDATE` 严守 `absExpireTime` |
| | [Twgs.MainServer/src/Helpers/UserSessionCleanupHostedService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Helpers/UserSessionCleanupHostedService.cs#L1-L43) | 注入 `INetService`（及可选 `TimeProvider` / 间隔）；每 15 分钟批量续期，且每日零点清理前先续期一次 |
| | [Twgs.Common/src/Stores/StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L62), [L78](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L78), [L189-L212](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L189-L212), [L756-L838](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L756-L838) | DDL `lastLoginIp` 改为 `VARCHAR(45)`；增 `MaxLastLoginIpLength = 45`、`normalizeLastLoginIp()` 写前 trim+截断；增 `ensureLastLoginIpColumnCapacityAsync()` 在 `init()` 启动平滑扩容 |
| 错误告警增强 | [Twgs.MainServer/src/Telemetry/ClientErrorReportOptions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportOptions.cs#L1-L36) | 增 `MaxReactSliceLength = 64`、`MaxUiModeLength = 16`、`DiscordComponentStackMaxLines = 4`、`DiscordComponentStackMaxChars = 350` |
| | [Twgs.MainServer/src/Telemetry/ClientErrorReportPayload.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportPayload.cs#L3-L53) | `ClientErrorLogRecord` 与 `DiscordAlertItem` 增 `ReactSlice`、`UiMode`；`DiscordAlertItem` 增 `ComponentStack` |
| | [Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L298-L326), [L406-L428](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L406-L428), [L503-L548](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L503-L548), [L700-L805](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L700-L805) | 解析校验可选 `reactSlice` 与 `uiMode` 白名单；JSONL 与 Discord embed 输出 `ReactSlice / UiMode`；Discord 附加截断 `ComponentStack` 代码块 |
| 4 组 Push 修复 | [Twgs.Grains.Common/src/Wars/GrainMpwManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwManager.cs#L154) | `createAtwAndBroadcast()`：`setMmrRoomId` → `setAtrRoomId` |
| | [Twgs.Grains.Common/src/Rooms/GrainMcrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMcrRoom.cs#L448-L460)<br>[Twgs.Grains.Common/src/Rooms/GrainCcrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainCcrRoom.cs#L449-L460)<br>[Twgs.Grains.Common/src/Rooms/GrainMfrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMfrRoom.cs#L452-L464) | `exeGmDelete*Room` 删房前抓取 `getUserIdSet()`，删房后推送既有 `MsgMcrDeleteRoom` / `MsgCcrDeleteRoom` / `MsgMfrDeleteRoom` |
| | [Twgs.Grains.Common/src/Rooms/GrainMrrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMrrRoom.cs#L84-L103), [L328-L340](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMrrRoom.cs#L328-L340)<br>[Twgs.Grains.Common/src/Rooms/GrainMmrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMmrRoom.cs#L84-L103), [L328-L340](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMmrRoom.cs#L328-L340) | ① `exeGmDelete*Room` 删房前抓 `getUserIdList()`，删房后推送 `Msg*DeleteRoomByServer`；② Ban 超时切选 CO 阶段后按每位在线玩家独立脱敏推送 `Msg*GetRoomPublicInfo` |
| | [Twgs.Grains.Common/src/Rooms/GrainAtrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainAtrRoom.cs#L88-L105) | Ban 超时切选 CO 阶段后按每位在线玩家独立脱敏推送 `MsgAtrGetRoomPublicInfo` |
| | [Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs#L345-L347), [L554-L611](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs#L554-L611) | ① `exeAtSetBootTimer` 与 `exeAtSetName` 补调 `_broadcastMsgAtGetTourneyInfo()`；② `updateOnAtwEnded` 错位复用 `_0002/_0003/_0004` 修正为 `_0005/_0006/_0007` |
| 设置校验 & 限流 | [Twgs.MainServer/src/netMessageHandler/user/NmhUserSetSettings.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserSetSettings.cs#L38-L64) | 抽出 `checkIsValidUserSettings()`，复用 `ServerErrorCode.MsgUserSetSettings0002` 校验贴图版本、动画倍速、透明度范围 |
| | [Twgs.Grains.Common/src/Users/GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L510-L518) | 修复 `CanAcceptNotFollowingMessages` 与 `UnitMoveAniSpeedMultiplierPct` 未判等即设 `isNeedPersist = true` |
| | [Twgs.Common/src/Net/NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs) | 放宽剩余 21 个高频交互限流（详见 §7 精确表） |

#### B. 服务端测试设施与测试文件（`TinyWarsGameServerCs`）

| 性质 | 文件路径 | 主要内容 |
| :--- | :--- | :--- |
| 修改测试设施 | [Twgs.MainServer.Tests/TestInfrastructure/TestDoubles.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/TestDoubles.cs#L13-L20) | `StubServerConfigurationManager` 支持 `updateConfiguration(...)` / `getHotConfiguration()` |
| | [Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs#L65-L120) | 暴露 `ConfigurationManager` 及可选 `maintenanceNotice` 参数 |
| | [Twgs.MainServer.Tests/TestInfrastructure/AuthTestHarness.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/AuthTestHarness.cs#L458-L473) | `InMemoryAuthNetService` 实现 `getActiveSessionIds()` |
| 扩展测试 | `HttpBootstrapAndConfigTests.cs`、`UserSessionStoreTests.cs`、`ClientErrorReportTests.cs`、`FuzzyNicknameSearchAndInteractiveLimiterTests.cs` | 覆盖热配置快照、批量续期与 `normalizeLastLoginIp`、`reactSlice`/`uiMode`/Discord `ComponentStack`、21 个新增放宽限流断言 |
| 新建测试 | `HotReloadAndMaintenanceNoticeTests.cs`、`UserSettingsValidationAndRoomPushTests.cs` | 覆盖 `ChangeToken` 热重载与非法回退、`maintenanceNotice` 三语/时间戳、`NmhUserSetSettings` 边界、`GrainUser` 幂等判等与房间 Push 脱敏契约 |

#### C. 客户端生产与测试文件（`TinyWarsClientInVite`，4 生产 + 4 测试，零 Barrel 改动）

| 性质 | 文件路径 | 主要职责变化 |
| :--- | :--- | :--- |
| 修改 Core | [src/gameConfigs/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts#L20-L30), [L193-L275](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts#L193-L275) | 新增 `HttpBootstrapMaintenanceNotice`；`HttpBootstrapInfo` 增 `maintenanceNotice`；`_parseHttpBootstrapPayload` 向后兼容解析与归一化 |
| | [src/appSessions/NetworkStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NetworkStore.ts#L30-L120) | `NetworkSnapshot` 增 `maintenanceNotice` + 值相等对比防无谓 `revision` 递增；导出纯选择器 `selectMaintenanceNoticeText(snapshot, languageType)` |
| | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L686-L700) | `_applyBootstrapInfo` 将 `info.maintenanceNotice ?? null` 同步至 `AppSessions_NetworkStore.updateState` |
| | [src/appSessions/ClientErrorReporter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/ClientErrorReporter.ts#L1-L55), [L360-L435](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/ClientErrorReporter.ts#L360-L435), [L548-L605](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/ClientErrorReporter.ts#L548-L605) | 导入 `UiBridges_PanelOverrideRegistry`、`UiBridges_LegacyRuntime`；增 `ClientErrorUiMode`、`reactSlice`、`uiMode` 与零抛错自动推断；预算截断保留新字段 |
| 扩展测试 | `tests/http-bootstrap-and-config.test.mjs`<br>`tests/network-lang-store.test.mjs`<br>`tests/app-core-bootstrap.test.mjs`<br>`tests/client-error-reporter.test.mjs` | 覆盖 `maintenanceNotice` 解析/回退/相等复用、`AppCore` 同步与复位、`reactSlice`/`uiMode` 自动推断与覆盖及字节预算裁剪 |

### 2.2 Tri-barrel 导出顺序与零 TDZ 核验

以下现有导出行号均已在基线 `78c97a01` 的 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 核实：

- L11：`export * as UiBridges_PanelOverrideRegistry from "./uiBridges/PanelOverrideRegistry.ts";`
- L14：`export * as UiBridges_LegacyRuntime from "./uiBridges/LegacyRuntime.ts";`
- L25：`export * as AppSessions_NavigationStore from "./appSessions/NavigationStore.ts";`
- L26：`export * as AppSessions_NetworkStore from "./appSessions/NetworkStore.ts";`
- L355：`export * as GameConfigs_Provider from "./gameConfigs/Provider.ts";`
- L375：`export * as AppSessions_ClientErrorReporter from "./appSessions/ClientErrorReporter.ts";`
- L376：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`

**零 TDZ 与边界证明**：
- `ClientErrorReporter.ts`（L375）新增值导入 `UiBridges_PanelOverrideRegistry`（L11 < L375）与 `UiBridges_LegacyRuntime`（L14 < L375），且仅在运行时 `_resolveReactSlice()` / `_resolveUiMode()` 函数体内调用并包 `try/catch`，零 TDZ。
- `NetworkStore.ts`（L26）仅新增对 `GameConfigs_Provider.HttpBootstrapMaintenanceNotice` 的纯类型导入（编译期擦除），以及 `Lang_Constants.LanguageType` 值比较（需留意 `Lang_Constants` 位于 L252 > L26，因此**禁止顶层求值**，仅在 `selectMaintenanceNoticeText()` 函数体内读取或使用 `0/1/2` 参数对照 `Lang_Constants`）。
- 三份 Barrel（`internal.ts`、`internalBoard.ts`、`internalLegacy.ts`）零增删、零重排。

### 2.3 目标架构拓扑图与关键时序图

```mermaid
flowchart TD
    subgraph Server["TinyWarsGameServerCs (零 Externals / 仅 lastLoginIp 列扩容)"]
        CFG["ServerConfigurationManager\n(ChangeToken 热刷新 HotRuntimeConfiguration)"]
        HBC["HttpBootstrapAndConfigService\n(/api/bootstrap schemaVersion=1 + maintenanceNotice)"]
        NET["NetService / UserConnectionMap\n(getActiveSessionIds)"]
        HOST["UserSessionCleanupHostedService\n(每 15 分钟续期 / 零点先续期后清理)"]
        SESS["StoreForUserSession\n(200 条分片条件 UPDATE)"]
        USR["StoreForUser\n(lastLoginIp VARCHAR(45))"]
        ERR["ClientErrorReportService\n(reactSlice + uiMode + Discord ComponentStack)"]
        GRN["Grains & Handlers\n(4 组 Push + 设置范围校验 + 21 项限流)"]
        CFG --> HBC
        NET --> HOST --> SESS
    end

    subgraph Client["TinyWarsClientInVite Core (零 Barrel / 零 Legacy 面板改动)"]
        GCP["GameConfigs_Provider\n(解析 maintenanceNotice)"]
        AC["AppSessions_AppCore\n(_applyBootstrapInfo)"]
        NS["AppSessions_NetworkStore\n(maintenanceNotice + selectMaintenanceNoticeText)"]
        CER["AppSessions_ClientErrorReporter\n(自动推断 reactSlice / uiMode)"]
        POR["PanelOverrideRegistry / LegacyRuntime"]
        HBC -->|"HTTP JSON"| GCP --> AC --> NS
        POR -.->|"运行时读取"| CER -->|"POST /api/client-error"| ERR
    end
```

```mermaid
sequenceDiagram
    participant Ops as "运维修改 appsettings.json"
    participant SCM as "ServerConfigurationManager"
    participant HBC as "HttpBootstrapAndConfigService"
    participant Client as "Client (AppCore / NetworkStore)"

    Ops->>SCM: "保存 DisabledReactSlices / MinClientVersion / MaintenanceNotice"
    SCM->>SCM: "ChangeToken.OnChange 触发 reload"
    alt "配置合法"
        SCM->>SCM: "Volatile.Write 原子替换 _hotConfiguration"
    else "JSON 损坏或配置段缺失"
        SCM-->>SCM: "记录 Warning，保留上一份有效快照"
    end
    Client->>HBC: "GET /api/bootstrap (启动或重连)"
    HBC->>SCM: "getHotConfiguration()"
    HBC-->>Client: "200 JSON (含最新 disabledReactSlices 与 maintenanceNotice)"
    Client->>Client: "同步 PanelOverrideRegistry + NetworkStore (免重启止血)"
```

```mermaid
sequenceDiagram
    participant Timer as "UserSessionCleanupHostedService (1m tick)"
    participant Net as "INetService (NetService)"
    participant DB as "StoreForUserSession (MySQL)"

    Note over Timer,DB: "每满 15 分钟或跨越 UTC 零点"
    Timer->>Net: "getActiveSessionIds() (去重在线快照)"
    Timer->>DB: "touchActiveSessionsAsync(ids, now) (按 200 条分片)"
    Note right of DB: "WHERE sessionId IN (...)<br/>AND idleExpireTime > @now<br/>AND absExpireTime > @now<br/>AND lastUsedTime + 3600 <= @now<br/>SET idleExpireTime = LEAST(..., absExpireTime)"
    alt "跨越 UTC 零点"
        Timer->>DB: "deleteExpiredSessionsAsync(now)"
        Note right of DB: "先续期后清理，绝不误删在线长连接会话"
    end
```

---

## 3. 改造项 1：热配置重载与 `/api/bootstrap` 三语维护公告（服务端 + 客户端）

### 3.1 `ServerConfiguration.cs`

新增维护公告配置类、属性及不可变热配置快照记录：

```csharp
public sealed class MaintenanceNoticeConfiguration {
    public string MessageZh             { get; init; } = string.Empty;
    public string MessageEn             { get; init; } = string.Empty;
    public string MessageEs             { get; init; } = string.Empty;
    public long?  EstimatedEndTimestamp { get; init; }
}

public sealed record HotRuntimeConfiguration(
    string                      MinClientVersion,
    string[]                    DisabledReactSlices,
    MaintenanceNoticeConfiguration? MaintenanceNotice
);
```

在 `ServerConfiguration` 末尾追加属性：

```csharp
public MaintenanceNoticeConfiguration? MaintenanceNotice { get; init; }
```

### 3.2 `ServerConfigurationManager.cs`

1. `IServerConfigurationManager` 增加**带默认实现**的接口方法（保护测试替身零破坏）：
   ```csharp
   HotRuntimeConfiguration getHotConfiguration() {
       var cfg = this.getConfiguration();
       return new HotRuntimeConfiguration(
           MinClientVersion    : cfg.MinClientVersion,
           DisabledReactSlices : cfg.DisabledReactSlices,
           MaintenanceNotice   : cfg.MaintenanceNotice
       );
   }
   ```
2. 构造函数错误码修正（[L49-L55](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfigurationManager.cs#L49-L55)）：删除错误的 `GameConfiguration_GetDefaultWeatherType_0000..0002` 覆盖参数，回退使用 `resolveConfiguration` 的默认参数（`Program_CreateSilo_0000..0003`）。
3. 原子热刷新机制：
   - 构造时保存 `private readonly IConfiguration _rawConfiguration = configuration;` 与 `private HotRuntimeConfiguration _hotConfiguration;`（初始值从 `this._configuration` 构造并归一化）；
   - 通过 `ChangeToken.OnChange(() => this._rawConfiguration.GetReloadToken(), this._reloadHotConfiguration)` 注册监听（保存 `IDisposable? _reloadRegistration`，在 `StopAsync` 中释放）；
   - `_reloadHotConfiguration()` 内用 `try/catch` 重新调用 `resolveConfiguration(this._rawConfiguration)`；仅提取热字段（`MinClientVersion`、`DisabledReactSlices`、`MaintenanceNotice`）构造新 `HotRuntimeConfiguration` 并以 `Volatile.Write(ref this._hotConfiguration, next)` 原子切换，若变化则打 `LogInformation`；若解析失败或配置缺失，打 `LogWarning` 并**保留旧 `_hotConfiguration` 不变**；
   - `getHotConfiguration()` 执行 `Volatile.Read(ref this._hotConfiguration)`（无锁热读）。
   - **安全红线**：`DatabaseName`、`Orleans*`、`SslCertificate*`、`TrustedProxyCidrs`、`WsAllowedOrigins`、`ServerUrl` 等启动期基础设施配置**绝不**参与运行期热切换。

### 3.3 `HttpBootstrapAndConfigService.cs`

1. 持有 `private readonly IServerConfigurationManager _configurationManager;`（保留原有测试构造函数兼容性）。
2. `BootstrapPayload` 保持 `SchemaVersion: 1`，新增可空字段（CamelCase 序列化为 `maintenanceNotice`）：
   ```csharp
   internal sealed record MaintenanceNoticePayload(
       string MessageZh,
       string MessageEn,
       string MessageEs,
       long?  EstimatedEndTimestamp
   );
   ```
3. 新增纯函数 `internal static MaintenanceNoticePayload? normalizeMaintenanceNotice(MaintenanceNoticeConfiguration? raw)`：
   - `raw == null` → 返回 `null`；
   - 三语文案各自 `Trim()`（控制单字段最大长度如 `500` 字符防配置误贴超长文本）；
   - 若三语文案**全部为空** → 返回 `null`（视作未启用公告）；
   - `EstimatedEndTimestamp` 仅在 `> 0` 时保留，否则规范化为 `null`。
4. `handleBootstrapAsync`（[L144-L210](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L144-L210)）：
   - 保持 `503` 排水、`405`、`429`、CORS、`no-store` 与 `HEAD` 行为严格不变；
   - 每请求调用 `var hot = this._configurationManager.getHotConfiguration();`，实时填入归一化后的 `MinClientVersion`、`DisabledReactSlices`、`MaintenanceNotice`。

### 3.4 客户端：`Provider.ts` / `NetworkStore.ts` / `AppCore.ts`

1. [src/gameConfigs/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts)：
   - 新增只读类型：
     ```ts
     export interface HttpBootstrapMaintenanceNotice {
         readonly messageZh             : string;
         readonly messageEn             : string;
         readonly messageEs             : string;
         readonly estimatedEndTimestamp : number | null;
     }
     ```
   - `HttpBootstrapInfo` 新增 `readonly maintenanceNotice : HttpBootstrapMaintenanceNotice | null;`；
   - `_parseHttpBootstrapPayload` 向后兼容规则：
     - `obj.maintenanceNotice === undefined || obj.maintenanceNotice === null` → `null`；
     - 非对象或数组 → 返回 `null`（整份 payload 判定非法）；
     - 校验 `messageZh`/`messageEn`/`messageEs` 若存在必为 `string`（否则非法），各自 `trim()`；三语均为空 → `null`；
     - `estimatedEndTimestamp` 若存在且非 `null`，必为正安全整数（否则非法）；缺失或 `null` → `null`。
2. [src/appSessions/NetworkStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NetworkStore.ts)：
   - `NetworkSnapshot` 新增 `maintenanceNotice : GameConfigs_Provider.HttpBootstrapMaintenanceNotice | null`（初始 `null`）；
   - `updateState()` 用字段级相等函数 `_areMaintenanceNoticesEqual(a, b)` 对比，相等时复用 `prev.maintenanceNotice` 引用且不无谓递增 `revision`；
   - 导出纯选择器 `selectMaintenanceNoticeText(snapshot: NetworkSnapshot, languageType: Lang_Constants.LanguageType): string | null`（仅在函数体内判断语种，避免与 `internal.ts` L252 的 `Lang_Constants` 发生顶层 TDZ）：
     - `Chinese`：`messageZh → messageEn → messageEs`
     - `English`：`messageEn → messageZh → messageEs`
     - `Spanish`：`messageEs → messageEn → messageZh`
     - 全部为空或 `maintenanceNotice == null` 返回 `null`。
3. [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)：
   - `_applyBootstrapInfo(info)` 将 `maintenanceNotice : info.maintenanceNotice ?? null` 一并写入 `AppSessions_NetworkStore.updateState(...)`；
   - `resetForTest()` / `_resetToLogin()` 保持既有语义（`NetworkStore` 的 `maintenanceNotice` 是服务端级公告，不随用户登出清空，仅随新 bootstrap 或 `resetForTest()` 更新/重置）。

---

## 4. 改造项 2：长连接 Session 批量滑动续期 & `User.lastLoginIp VARCHAR(45)`（服务端）

### 4.1 在线活跃 `sessionId` 收集（零破坏默认接口方法）

- [INetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/INetService.cs)：新增 `public long[] getActiveSessionIds() => [];`（既有 7 个测试替身无需改动）。
- [UserConnectionMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/UserConnectionMap.cs)：新增
  ```csharp
  public long[] getActiveSessionIds() {
      lock (this._lock) {
          return this._connectionToSessionId.Count == 0
              ? []
              : [.. this._connectionToSessionId.Values.Distinct()];
      }
  }
  ```
- [NetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs)：实现 `public long[] getActiveSessionIds() => this._userConnectionMap.getActiveSessionIds();`。

### 4.2 `StoreForUserSession.cs` — 分批条件 `UPDATE`

新增常量：
```csharp
public const uint ActiveSessionTouchThrottleSeconds = 3600u;
public const int  ActiveSessionTouchBatchSize       = 200;
```

新增 `IUserSessionRepository.touchActiveSessionsByIdsAsync(IReadOnlyList<long> sessionIds, uint nowTimestamp, uint throttleSeconds)` 与公开方法 `StoreForUserSession.touchActiveSessionsAsync(IEnumerable<long> sessionIds, uint nowTimestamp)`：
- 过滤 `id > 0` 并去重；为空直接返回 `0`；
- 按 `ActiveSessionTouchBatchSize`（200）分片循环执行，累加受影响行数；
- 精确 SQL（严格防复活已过期/已撤销会话、严格受 `absExpireTime` 封顶、防 `uint` 溢出）：
  ```sql
  UPDATE  UserSession
  SET     lastUsedTime   = @now,
          idleExpireTime = CASE
              WHEN isPersistent = 1 THEN LEAST(@persistentNextIdle, absExpireTime)
              ELSE LEAST(@tempNextIdle, absExpireTime)
          END
  WHERE   sessionId IN (@id0, @id1, ...)
  AND     idleExpireTime > @now
  AND     absExpireTime  > @now
  AND     lastUsedTime  <= @maxEligibleLastUsed;
  ```
  其中：
  - `maxEligibleLastUsed = nowTimestamp > throttleSeconds ? nowTimestamp - throttleSeconds : 0u`（若 `nowTimestamp < throttleSeconds` 直接返回 `0` 避免无符号下溢）；
  - `persistentNextIdle = addSecondsClamped(nowTimestamp, PersistentIdleTtlSeconds)`；
  - `tempNextIdle = addSecondsClamped(nowTimestamp, TempIdleTtlSeconds)`。

### 4.3 `UserSessionCleanupHostedService.cs` — 每 15 分钟续期 + 零点先续期后清理

- 注入 `INetService netService`（可选 `TimeProvider? timeProvider = null` 与 `TimeSpan? touchInterval = null` 默认 15 分钟，便于单测确定性推进时钟）。
- 在既有 1 分钟 `PeriodicTimer` 循环中：
  1. 若到达 UTC 新的一天**或**距上次续期已满 15 分钟 → 先执行 `await this.touchActiveSessionsOnceAsync(stoppingToken)`（异常仅 `LogError` 不终止后台服务）；
  2. 仅当跨越 UTC 新的一天 → 再执行 `deleteExpiredSessionsAsync(now)`。
- **顺序保证**：每日清理前必先续期在线活跃会话，彻底杜绝边界竞争误删。

### 4.4 `StoreForUser.cs` — `lastLoginIp` 平滑扩容至 `VARCHAR(45)`

1. 新增常量与纯归一化函数：
   ```csharp
   public const int MaxLastLoginIpLength = 45;

   internal static string normalizeLastLoginIp(string? ip) {
       if (string.IsNullOrEmpty(ip)) {
           return string.Empty;
       }
       var trimmed = ip.Trim();
       return trimmed.Length <= MaxLastLoginIpLength
           ? trimmed
           : trimmed[..MaxLastLoginIpLength];
   }
   ```
2. 建表 DDL（[L62](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L62)）由 `VARCHAR(30)` 改为 `VARCHAR(45)`。
3. 模仿既有 [ensurePasswordColumnCapacityAsync()](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L189-L212) 新增 `ensureLastLoginIpColumnCapacityAsync()`（查 `INFORMATION_SCHEMA.COLUMNS`，当 `CHARACTER_MAXIMUM_LENGTH < 45` 时执行 `ALTER TABLE User MODIFY COLUMN lastLoginIp VARCHAR(45) CHARACTER SET utf8mb4 NOT NULL DEFAULT ''`），并在 `init()` 中紧随 `ensurePasswordColumnCapacityAsync()` 调用。
4. 在 [L768](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L768) 与 [L837](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L837) 写入参数处统一套用 `normalizeLastLoginIp(...)` 兜底。

---

## 5. 改造项 3：`/api/client-error` `reactSlice` / `uiMode` 与 Discord 组件栈告警（服务端 + 客户端）

### 5.1 客户端 [ClientErrorReporter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/ClientErrorReporter.ts)

1. 新增导入：`UiBridges_PanelOverrideRegistry`（L11）、`UiBridges_LegacyRuntime`（L14）。
2. 新增类型与字段（保持 `schemaVersion: 1`）：
   ```ts
   export type ClientErrorUiMode = "react" | "hybrid" | "legacy";
   ```
   - `ClientErrorReportExtra` 新增可选 `reactSlice?: string;`、`uiMode?: ClientErrorUiMode;`
   - `ClientErrorReportPayload` 新增 `readonly reactSlice : string;`、`readonly uiMode : ClientErrorUiMode | "";`
3. 常量上限：`MAX_REACT_SLICE_LEN = 64`。
4. **自动推断真值表**（全部包在 `try/catch` 内，绝不因诊断辅助抛出二次异常）：

   | 场景 | `_resolveReactSlice()` | `_resolveUiMode()` |
   | :--- | :--- | :--- |
   | 调用方显式传入 `extra.reactSlice` / `extra.uiMode` | 使用净化后的显式值 | 使用校验后的显式值 |
   | `currentRoute` 命中 `PanelOverrideRegistry.getMatchedReactRouteSliceId()` 且 `isRouteOwnedByReact()` 为 `true` | 返回 `sliceId` | 若 `LegacyRuntime.getSnapshot().hybridSceneStatus === "active"` 或已加载混跑 → `"hybrid"`，否则 `"react"` |
   | `kind === "reactErrorBoundary"`（未命中路由级注册，如 React 弹窗覆写） | `""`（或显式传入） | 若 `LegacyRuntime.getSnapshot().hasHandle` → `"hybrid"`，否则 `"react"` |
   | `LegacyRuntime.getSnapshot().hasHandle` 且未命中 React 托管路由 | `""` | 若 `PanelOverrideRegistry.getSnapshot().registeredRouteTypes.length > 0 \|\| registeredPanelIds.length > 0` → `"hybrid"`，否则 `"legacy"` |
   | 启动早期未知态 | `""` | `"legacy"`（仅当无任何 React 注册时） |

5. `_serializeWithinByteBudget` 保留 `reactSlice` 与 `uiMode` 不参与截断（体积 < 90 字节），继续仅按 `stack → componentStack → message → userAgent` 顺序裁剪。

### 5.2 服务端 Telemetry 3 文件

1. [ClientErrorReportOptions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportOptions.cs)：新增
   - `MaxReactSliceLength = 64`
   - `MaxUiModeLength = 16`
   - `DiscordComponentStackMaxLines = 4`
   - `DiscordComponentStackMaxChars = 350`
2. [ClientErrorReportPayload.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportPayload.cs)：
   - `ClientErrorLogRecord` 与 `DiscordAlertItem` 均追加 `string ReactSlice`、`string UiMode`；
   - `DiscordAlertItem` 追加 `string ComponentStack`（**严禁**将 `ClientIp` 加入 `DiscordAlertItem`）。
3. [ClientErrorReportService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs)：
   - 白名单 `AllowedUiModes = { "", "react", "hybrid", "legacy" }`；
   - `tryParseAndSanitizePayload` 解析可选 `reactSlice`（`allowNewlines: false`, `MaxReactSliceLength`）与可选 `uiMode`（`allowNewlines: false`, `MaxUiModeLength`，不在白名单内返回 `false` → HTTP `400`；缺失/null 规范化为 `""` 保持完全向后兼容）；
   - `buildDiscordEmbedJson`：
     - 新增 inline 字段 `new { name = "Slice / Mode", value = $"{nonEmptyOrDash(escapeCodeFence(item.ReactSlice))} / {nonEmptyOrDash(item.UiMode)}", inline = true }`；
     - 当 `item.ComponentStack` 非空白时，使用既有 `formatFirstStackLines(item.ComponentStack, DiscordComponentStackMaxLines, DiscordComponentStackMaxChars)` 追加至 `description` 末尾（`ComponentStack:\n\`\`\`\n...\n\`\`\``），严格转义三反引号且总长远低于 Discord 4096 字符限制。
   - 保持 `computeServerSignature` 算法不变（避免破坏既有告警签名与冷却合并）。

---

## 6. 改造项 4：服务端 4 组 Push 修复、设置校验与错位错误码修正（服务端）

### 6.1 4 组 Push / 广播修复（客户端均已有对应监听，零前端 Push 新增）

1. **ATW 开战广播字段修正**（[GrainMpwManager.cs L154](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwManager.cs#L154)）：
   - 原：`msgData.setMmrRoomId(roomInfo.getRoomId());`
   - 改：`msgData.setAtrRoomId(roomInfo.getRoomId());`（对齐 [CommonProto.proto L6102](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L6102)）。
2. **5 个房型 GM 删房通知原房内玩家**：
   - **关键顺序**：必须在 `await this._deleteRoom()` 清空 `_mcrRoomInfo`/`_ccrRoomInfo`/`_mfrRoomInfo`/`_mrrRoomInfo`/`_mmrRoomInfo` **之前**先提取在线接收者 ID 集合。
   - `GrainMcrRoom.exeGmDeleteMcrRoom`（[L448](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMcrRoom.cs#L448)）→ 提取 `this._mcrRoomInfo?.getPlayerDataList().getUserIdSet()` → 删房后 `this._netService.push(targetUserIds, deleteMsg.createNetPacket())`（`MsgMcrDeleteRoom`）；
   - `GrainCcrRoom.exeGmDeleteCcrRoom`（[L449](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainCcrRoom.cs#L449)）→ 同理推送 `MsgCcrDeleteRoom`；
   - `GrainMfrRoom.exeGmDeleteMfrRoom`（[L452](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMfrRoom.cs#L452)）→ 同理推送 `MsgMfrDeleteRoom`；
   - `GrainMrrRoom.exeGmDeleteMrrRoom`（[L328](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMrrRoom.cs#L328)）→ 提取 `this._getRoomInfo()?.getUserIdList()` → 删房后推送 `MsgMrrDeleteRoomByServer`；
   - `GrainMmrRoom.exeGmDeleteMmrRoom`（[L328](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMmrRoom.cs#L328)）→ 提取 `this._getRoomInfo()?.getUserIdList()` → 删房后推送 `MsgMmrDeleteRoomByServer`。
   - GM 本人仍仅收 `MsgGmDelete*Room` 响应（若 GM 本人恰在房内也收到删房广播，无害且一致）。
3. **3 个匹配房 Ban 阶段超时切选 CO 阶段推送 `Msg*GetRoomPublicInfo`**：
   - 在 `GrainAtrRoom._checkAndInit()`（[L88-L105](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainAtrRoom.cs#L88-L105)）、`GrainMrrRoom._checkAndInit()`（[L84-L103](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMrrRoom.cs#L84-L103)）、`GrainMmrRoom._checkAndInit()`（[L84-L103](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Rooms/GrainMmrRoom.cs#L84-L103)）的 `await StoreFor*Room.updateRoomInfo(...)` 之后：
   - 遍历 `roomInfo.getPlayerDataList()` 中每个在线 `userId`，**逐人独立调用** `generateRoomPublicInfo(roomInfo, userId)` 脱敏后再 `this._netService.push(userId, response.createNetPacket())`（**严禁**共用同一份 `RoomInfo` 广播，防止泄露对手 CO / Ban 信息）。
4. **AutoTourney 修改 BootTimer / 名称补充广播**（[GrainAutoTourney.cs L576, L610](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs#L576)）：
   - 在 `exeAtSetBootTimer` 与 `exeAtSetName` 各自 `this._netService.reply(...)` 之后补调 `this._broadcastMsgAtGetTourneyInfo();`（与同文件 `exeAtSetRegistrationDuration` L390、`exeAtSetAdjustmentDuration` L426 完全对齐）。

### 6.2 `NmhUserSetSettings` 范围校验、`GrainUser` 冗余写库与错位错误码修正

1. [NmhUserSetSettings.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserSetSettings.cs#L38-L64)：新增 `internal static bool checkIsValidUserSettings(User.Types.UserSettings newSettings)`，非法时返回既有未使用错误码 **`ServerErrorCode.MsgUserSetSettings0002`**：
   - `HasUnitAndTileTextureVersion`：`newSettings.UnitAndTileTextureVersion is 0 or 1`；
   - `HasUnitMoveAniSpeedMultiplierPct`：`newSettings.UnitMoveAniSpeedMultiplierPct is >= 100 and <= 500`；
   - `OpacitySettings != null`：4 个 `Has*` 字段各自存在时必满足 `is >= 0 and <= 100`（`TileBaseOpacity`、`TileDecorationOpacity`、`TileObjectOpacity`、`UnitOpacity`）。
2. [GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L510-L518)：
   - `CanAcceptNotFollowingMessages`：补判 `((!currSettings.HasCanAcceptNotFollowingMessages) || (newSettings.CanAcceptNotFollowingMessages != currSettings.CanAcceptNotFollowingMessages))`；
   - `UnitMoveAniSpeedMultiplierPct`：补判 `((!currSettings.HasUnitMoveAniSpeedMultiplierPct) || (newSettings.UnitMoveAniSpeedMultiplierPct != currSettings.UnitMoveAniSpeedMultiplierPct))`。
3. 错位错误码修正（仅使用 `ServerErrorCode.cs` 既有枚举值，零 `ErrorCodeGenerator` 改动）：
   - [ServerConfigurationManager.cs L51-L55](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfigurationManager.cs#L51-L55)：改用默认的 `Program_CreateSilo_0000..0003`；
   - [GrainAutoTourney.cs L345-L347](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs#L345-L347)：将重复使用的 `_0002/_0003/_0004` 改为既有空闲的 `GrainAutoTourney_UpdateOnAtwEnded_0005`、`_0006`、`_0007`。

---

## 7. 改造项 5：剩余 21 个高频交互限流放宽（[NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs)）

仅调整 `(maxRequestsPerSecond, recoveryPerSecond)`，消息 `type` 编号严格不变：

| 分组 | 字段名 | 实测行号 | `type` | 原值 | 新值 |
| :--- | :--- | :-: | :-: | :-: | :-: |
| 战局标记（3） | `NrlMpwCommonMarkGrid` | L113 | 172 | `(2, 1)` | **`(8, 3)`** |
| | `NrlMpwCommonSetHiddenGridMarkTypeIdList` | L114 | 173 | `(2, 1)` | **`(6, 2)`** |
| | `NrlMpwCommonSetGridMarkList` | L115 | 174 | `(2, 1)` | **`(6, 2)`** |
| RogueLike 商店（5） | `NrlRlwShopBuyTalent` | L336 | 577 | `(2, 1)` | **`(6, 2)`** |
| | `NrlRlwShopBuyOwnedTalent` | L337 | 583 | `(2, 1)` | **`(6, 2)`** |
| | `NrlRlwShopBuyUnitAltTalent` | L338 | 584 | `(2, 1)` | **`(6, 2)`** |
| | `NrlRlwShopSellTalent` | L340 | 579 | `(2, 1)` | **`(6, 2)`** |
| | `NrlRlwShopReroll` | L341 | 580 | `(2, 1)` | **`(6, 2)`** |
| 评分（2） | `NrlUserSetMapRating` | L32 | 34 | `(2, 1)` | **`(6, 2)`** |
| | `NrlReplaySetSelfRating` | L78 | 120 | `(2, 1)` | **`(6, 2)`** |
| 自定义房 AI 槽（3） | `NrlMcrSetDummySettings` | L101 | 154 | `(2, 1)` | **`(6, 2)`** |
| | `NrlMfrSetDummySettings` | L187 | 334 | `(2, 1)` | **`(6, 2)`** |
| | `NrlCcrSetDummySettings` | L205 | 354 | `(2, 1)` | **`(6, 2)`** |
| 排位/锦标赛 Ban（5） | `NrlMrrSetBannedNormalMapIdArray` | L152 | 262 | `(2, 1)` | **`(6, 2)`** |
| | `NrlMrrSetBannedCoIdArray` | L158 | 269 | `(2, 1)` | **`(6, 2)`** |
| | `NrlMmrSetBannedNormalMapIdArray` | L217 | 382 | `(2, 1)` | **`(6, 2)`** |
| | `NrlMmrSetBannedCoIdArray` | L223 | 389 | `(2, 1)` | **`(6, 2)`** |
| | `NrlAtrSetBannedCoIdArray` | L259 | 463 | `(2, 1)` | **`(6, 2)`** |
| 图管标签/开关（3） | `NrlMmSetWarRuleAvailability` | L62 | 100 | `(2, 1)` | **`(6, 2)`** |
| | `NrlMmSetMapEnabled` | L63 | 101 | `(2, 1)` | **`(6, 2)`** |
| | `NrlMmSetMapTagIdFlags` | L66 | 104 | `(2, 1)` | **`(6, 2)`** |

**严格不动的高危/重型限流（抽样）**：`NrlUserRegister`、`NrlUserLogin`、`NrlUserSilentLogin`、`NrlUserRequestEmailVerificationCode`、`NrlUserRequestPasswordVerificationCode`、`NrlUserResetPasswordWithEmail`、`NrlUserVerifyEmail`、`NrlUserCompleteAccount`、`NrlUserSetPassword`、`NrlUserSetNickname`、`NrlUserSetDiscordInfo`、`NrlChatAddMessage`、`NrlMcrCreateRoom`、`NrlCcrCreateRoom`、`NrlMfrCreateRoom`、`NrlMeSubmitNormalMap`、`NrlSpmValidateSrw`、`NrlCampaignValidateWar`、`NrlRlwSubmitLevelClear`、`NrlGm*`、`NrlCmCreateCampaign`、`NrlRmCreateCampaign`。

---

## 8. 分阶段施工计划、测试矩阵、关键陷阱与验收方案

### 8.1 4 个 Phase 施工编排

1. **Phase 1（Server 热重载 + 维护公告 + Session 批量续期 + `lastLoginIp` + ClientError 告警）**
   - 改动：`ServerConfiguration.cs`、`ServerConfigurationManager.cs`、`HttpBootstrapAndConfigService.cs`、`INetService.cs`、`UserConnectionMap.cs`、`NetService.cs`、`StoreForUserSession.cs`、`UserSessionCleanupHostedService.cs`、`StoreForUser.cs`、`ClientErrorReport{Options,Payload,Service}.cs`；
   - 测试设施与单测：`TestDoubles.cs`、`KestrelTestServer.cs`、`AuthTestHarness.cs`、新建 `HotReloadAndMaintenanceNoticeTests.cs`、扩展 `HttpBootstrapAndConfigTests.cs`、`UserSessionStoreTests.cs`、`ClientErrorReportTests.cs`。
2. **Phase 2（Server 4 组 Push 修复 + 设置范围校验/错位错误码 + 21 项限流放宽）**
   - 改动：`GrainMpwManager.cs`、`Grain{Mcr,Ccr,Mfr,Mrr,Mmr,Atr}Room.cs`、`GrainAutoTourney.cs`、`NmhUserSetSettings.cs`、`GrainUser.cs`、`NetRequestLimiter.cs`；
   - 单测：新建 `UserSettingsValidationAndRoomPushTests.cs`、扩展 `FuzzyNicknameSearchAndInteractiveLimiterTests.cs`。
3. **Phase 3（Client Core 4 文件 + 4 份单测）**
   - 改动：`src/gameConfigs/Provider.ts`、`src/appSessions/NetworkStore.ts`、`src/appSessions/AppCore.ts`、`src/appSessions/ClientErrorReporter.ts`；
   - 单测：扩展 `tests/http-bootstrap-and-config.test.mjs`、`tests/network-lang-store.test.mjs`、`tests/app-core-bootstrap.test.mjs`、`tests/client-error-reporter.test.mjs`。
4. **Phase 4（双仓全量门禁 + Chrome 真机冒烟 + 验收回写）**
   - Server：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`、`dotnet test TinyWarsGameServerCs.sln --no-restore`；
   - Client：`npx eslint .`、`npm run check`、`npm test`、`npm run build`；
   - 使用 `chrome-devtools-local` MCP 在 `vite preview` 下执行轻量冒烟（确认 `/api/bootstrap` 兼容、零 console 报错、零 `*.js.map` 请求）；
   - 回写本文档 §8.4 验收记录并复核三仓 `git status --short`。

### 8.2 双仓精确测试矩阵

| 仓库 | 测试文件 | 核心断言 |
| :--- | :--- | :--- |
| Server | `HotReloadAndMaintenanceNoticeTests.cs`（新建） | `ChangeToken` 触发后 `/api/bootstrap` 免重启返回新 `disabledReactSlices`/`minClientVersion`/`maintenanceNotice`；非法重载保留旧快照；全空三语归一化为 `null`；负/零 `estimatedEndTimestamp` 归一化为 `null` |
| Server | `HttpBootstrapAndConfigTests.cs`（扩展） | 既有 8 字段断言更新为兼容含 `maintenanceNotice: null` 的 9 字段；验证 `HEAD` 与 `GET` 一致及 `503` 排水不变 |
| Server | `UserSessionStoreTests.cs`（扩展） | `touchActiveSessionsAsync` 200 条分片、空集合短路、已过期/已撤销会话不复活、`idleExpireTime` 严守 `absExpireTime` 封顶、1 小时节流跳过；`normalizeLastLoginIp` 对 IPv4 / 45 位 IPv6 / 超长截断；`UserSessionCleanupHostedService` 零点先续期再清理顺序 |
| Server | `ClientErrorReportTests.cs`（扩展） | `reactSlice` / `uiMode` 合法/缺失/超长/非法 `uiMode`（400）；JSONL 与 Discord embed 均输出 `Slice / Mode`；Discord 包含截断 `ComponentStack`（≤4 行/≤350 字符）且绝不含 `ClientIp` |
| Server | `UserSettingsValidationAndRoomPushTests.cs`（新建） | `checkIsValidUserSettings` 覆盖贴图版本 `0/1/2`、倍速 `99/100/500/501`、透明度 `-1/0/100/101`；`GrainUser.updateUserSettings` 同值提交不置脏；`createAtwAndBroadcast` 写 `AtrRoomId` 非 `MmrRoomId`；`exeGmDelete*Room` 推送房内玩家；Ban 超时推送按玩家逐人脱敏 |
| Server | `FuzzyNicknameSearchAndInteractiveLimiterTests.cs`（扩展） | 新增 21 个放宽限流期望值与高危防刷限流未改动断言 |
| Client | `tests/http-bootstrap-and-config.test.mjs`（扩展） | `_parseHttpBootstrapPayload` 兼容缺失/`null`/合法三语/全空/非法 `maintenanceNotice` |
| Client | `tests/network-lang-store.test.mjs`（扩展） | `maintenanceNotice` 值相等不递增 `revision`；`selectMaintenanceNoticeText` 三语优先级回退 |
| Client | `tests/app-core-bootstrap.test.mjs`（扩展） | `_applyBootstrapInfo` 同步 `maintenanceNotice` 至 `NetworkStore` 及 `resetForTest` 复位 |
| Client | `tests/client-error-reporter.test.mjs`（扩展） | `reactSlice` / `uiMode` 自动推断 4 分支矩阵、显式覆盖、超长字节预算裁剪保留新字段 |

### 8.3 关键陷阱清单

1. **Ban 超时推送脱敏红线**：`GrainAtrRoom` / `GrainMrrRoom` / `GrainMmrRoom` 在 Ban 阶段超时切选 CO 阶段时，**绝不可**把同一份 `RoomInfo` 推送给多个玩家——必须逐人调用 `generateRoomPublicInfo(roomInfo, userId)`，否则会泄露对手的 CO/Ban 信息。
2. **`exeGmDelete*Room` 提取接收者时机**：必须在 `await this._deleteRoom()` 清空 `_roomInfo` 之前快照房内玩家 ID 集合，否则删房后无法推送。
3. **`ChangeToken.OnChange` 原子性与异常隔离**：重读配置时不得修改已有 `ServerConfiguration` 实例字段，必须构造新的不可变 `HotRuntimeConfiguration` 并用 `Volatile.Write` 整体切换；异常时保留旧快照。
4. **Session 批量续期 `uint` 下溢与复活风险**：当 `nowTimestamp < throttleSeconds` 时必须短路防 `uint` 无符号下溢；`WHERE` 必带 `idleExpireTime > @now AND absExpireTime > @now` 防止复活已过期或并发撤销的会话。
5. **C# 默认接口方法兼容性**：`INetService.getActiveSessionIds()` 与 `IServerConfigurationManager.getHotConfiguration()` 必须提供默认实现，严禁修改另外 7 个无关测试替身。
6. **客户端 `ClientErrorReporter` 零二次异常与 TDZ**：`_resolveReactSlice()` / `_resolveUiMode()` 须包在 `try/catch` 中；`NetworkStore.selectMaintenanceNoticeText()` 严禁在模块顶层读取 `Lang_Constants`（L252 > L26）。

### 8.4 Phase 4 验收结果记录（2026-12-31）

- [x] Phase 1：Server 热重载 + 维护公告 + Session 批量续期 + `lastLoginIp VARCHAR(45)` + `ClientErrorReport` 告警增强及单测（Server `eed41659`）
- [x] Phase 2：Server 4 组 Push 修复 + `NmhUserSetSettings` 校验 / `GrainUser` 冗余写库 / 错位错误码 + 21 项限流放宽及单测（Server `be3931e1`）
- [x] Phase 3：Client `Provider` / `NetworkStore` / `AppCore` / `ClientErrorReporter` 及 4 份单测（Client `de71e66d`）
- [x] Phase 4：双仓门禁全绿（`dotnet build`、`dotnet test`、ESLint 变动文件与全仓忽略核验、`npm run check`、`npm run testEgretCircleRef`、定向测试、全量 `npm test`、`npm run build` 与 `dist/` 核验）+ `chrome-devtools-local` MCP 真机冒烟与双仓联调 E2E 通过

#### 实测明细

- **三仓提交基线（零 `TinyWarsExternals` / 零 `CommonProto.proto` / 零根 `README.md` 改动）**：
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`eed41659`（Phase 1）、`be3931e1`（Phase 2），工作区干净。
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`6d4fe3a5`（设计文档）、`de71e66d`（Phase 3）及本次 Phase 4 验收回写。
  - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`（零改动，工作区干净）。
- **服务端自动化门禁（`TinyWarsGameServerCs`）**：
  - `dotnet build TinyWarsGameServerCs.sln --no-restore -m:1 --verbosity quiet`（`Debug`）：exit `0`（`0` 警告，`0` 错误，`44.29s`）。
  - `dotnet test TinyWarsGameServerCs.sln --no-restore --no-build -m:1 --verbosity normal`（`Debug`）：exit `0`，**237 / 237** 通过（`8.9278s`，`0` 警告，`0` 错误）。
    - Phase 0D-6e 相关测试类：`HotReloadAndMaintenanceNoticeTests`（`4`）、`HttpBootstrapAndConfigTests`（`12`）、`UserSessionStoreTests`（`8`）、`ClientErrorReportTests`（`11`）、`UserSettingsValidationAndRoomPushTests`（`7`）、`FuzzyNicknameSearchAndInteractiveLimiterTests`（`16`）。
- **客户端自动化门禁（`TinyWarsClientInVite`）**：
  - Phase 3 变动 8 文件 ESLint：exit `0`（`0` error / `0` warning）。
  - 全仓 ESLint 汇总：`totalFiles: 2940`、`distFiles: 0`（确认 `dist/**` 已忽略）、`filesWithIssues: 1820`、`totalErrors: 35006`、`totalWarnings: 166`。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` 错误）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`12202.93 ms`）。
  - 定向 6 文件测试矩阵（`http-bootstrap-and-config`、`network-lang-store`、`app-core-bootstrap`、`client-error-reporter`、`internal-modules`、`constant-map-inlining`）：exit `0`，**71 / 71** 通过（`0` 失败，`0` 跳过，`16292.20 ms`）。
  - 全量 `npm test`：exit `0`，**1149 / 1149** 通过（`0` 失败，`0` 取消，`0` 跳过，`219621.56 ms`）。
    - 架构不变量确认：`DomainReadModelRegistry = 84`、`KnownPanelOpenDataMap = 134`、Push 监听器 = `97` 条唯一消息、`CommonBlockPanel` = `8` 文件白名单、`LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers`。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3237` modules，`2.56s`，零 sourcemap 警告）。
- **`dist/` 产物与 Hidden SourceMap 核验**：
  - `dist/index.html`：`htmlHasMap: false`，`htmlPreloads: ["/favicon.ico", "/favicon.ico"]`（零 `board-` / `legacy-` / `AllSkins-` 预载）。
  - `dist/assets/*.js`（5 份，均 `hasSourceMappingUrl: false`、`hasLocalhost4000: false`）：`rolldown-runtime-XKyaHtl9.js`（`726 B`）、`index-Dqg6TzJL.js`（`5,095 B`）、`board-Sa3-JcsE.js`（`516,366 B`）、`legacy-BiUwSA9M.js`（`2,714,998 B`，唯一引用 `AllSkins-`）、`core-VUrsmn-8.js`（`5,034,528 B`）。
  - `dist/assets/*.js.map`（4 份，均 `version: 3` 且 `hasMappings: true`）：`index-Dqg6TzJL.js.map`（`10,202 B`，`2` sources）、`board-Sa3-JcsE.js.map`（`2,124,443 B`，`52` sources）、`legacy-BiUwSA9M.js.map`（`10,523,565 B`，`417` sources）、`core-VUrsmn-8.js.map`（`23,137,888 B`，`2710` sources）。
- **真实 Chrome（`chrome-devtools-local` MCP）验收**：
  - **Stage A — `vite preview` 生产冒烟（`http://127.0.0.1:4173/`，`isolatedContext: "phase0d6e-preview"`，tab `94`）**：`<canvas>` `1280×720` 正常挂载；`0` 个 `*.js.map` 请求；`0` 个 `127.0.0.1:4173` 失败请求；`AllSkins-BTNAzpvL.json`（`reqid=12`，`startTime: 259`）晚于 `legacy-BiUwSA9M.js`（`reqid=8`，`startTime: 172`）加载；`0` 个本地 JS 运行时错误（仅生产 `ws_legacy.tinywars.online` 跨域 `/api/bootstrap` CORS 与 `wss://` 握手预期报错，并已回退）。
  - **Stage B — 本地双仓联调 E2E（`Twgs.MainServer` `4012` / Orleans `11122` & `30022` + `vite dev` `5182`，`isolatedContext: "phase0d6e-live-e2e"`，tab `95`）**：
    - 服务端启动日志实证：`StoreForUser|[Init] Expanding User.lastLoginIp from VARCHAR(30) to VARCHAR(45).` 平滑扩容成功（零错误）；`UserSessionCleanupHostedService|[ExecuteAsync] Start! InitialUtcDate=12/31/2026, TouchInterval=00:15:00`。
    - `GET http://127.0.0.1:4012/api/bootstrap` 返回 `200`（`schemaVersion: 1`，`disabledReactSlices: ["settings"]`，`maintenanceNotice: { messageZh: "计划维护测试", messageEn: "Planned maintenance test", messageEs: "Mantenimiento programado", estimatedEndTimestamp: 1893456000 }`）；`GET /api/config/A0000000.bin?h=7f152b6cda25` 返回 `200`。
    - 客户端 `Networks_Manager.getServerUrl()` 为 `"ws://127.0.0.1:4012"`；`AppSessions_NetworkStore.getSnapshot()` 与 `UiBridges_PanelOverrideRegistry.getDisabledSlices()` 同步一致；`selectMaintenanceNoticeText` 对 `Chinese / English / Spanish` 分别返回 `"计划维护测试"` / `"Planned maintenance test"` / `"Mantenimiento programado"`。
    - `POST http://127.0.0.1:4012/api/client-error`：合法载荷（`reactSlice: "settings"`、`uiMode: "hybrid"`、`componentStack: "at SettingsView\nat AppShell"`）返回 `204`；非法 `uiMode: "invalid-mode"` 负面探针返回 `400`；真实调用 `AppSessions_ClientErrorReporter.reportReactError(...)` 触发 beacon 返回 `204`。服务端 `Twgs.MainServer/bin/Debug/net10.0/logs/client-errors-2026-12-31.jsonl` 写入 2 条记录，均包含 `"reactSlice":"settings","uiMode":"hybrid"` 与 `"componentStack":"at SettingsView\nat AppShell"`，非法 `400` 请求未落盘。
    - 控制台除刻意发送的 `400` 负面探针（`msgid=13`）外 `0` 报错，网络请求零非预期失败。
- **红线与清理确认**：
  - `TinyWarsClientInVite`（`78c97a01..HEAD`）、`TinyWarsGameServerCs`（`50328c55..HEAD`）与 `TinyWarsExternals`（`4ec80997e..HEAD`）红线路径 diff 均为空；`TinyWarsGameServerCs` 与 `TinyWarsExternals` `git status --short` 均为空。
  - 已关闭临时 Chrome 标签页 `94`、`95`（保留预存标签页 `4`）；已停止本次启动的临时后台服务（`4173`、`4012`、`5182`），`manage_task(list)` 为空。
