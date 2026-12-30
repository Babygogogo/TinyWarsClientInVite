# Phase 0D-6c：入口安全与可信代理、`/api/bootstrap` 版本协商、前后端表单校验拉齐、RPC `AbortSignal`、游客重登兜底与热点统计缓存设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0D-6c**（三仓联动、**零 `CommonProto.proto` 改动**、**零三份 Barrel 改动**、**保留 `ErrorText.ts` 不拆**：`TinyWarsExternals` `langTextGenerator` 补齐 4 条正式三语文案 `A1084`/`A1085`/`B1572`/`B1573`；`TinyWarsGameServerCs` 落地配置驱动可信代理 CIDR、WS `Origin` 校验与原子连接上限、HTTP 安全响应头与 JSON 压缩、`/api/bootstrap` 扩充 `minClientVersion`/`protocolVersion`、Discord ID 允许空串解绑、`StoreForUser.getUserStatistics()` 60s 进程内 TTL + 单飞缓存；`TinyWarsClientInVite` 落地 `Users_Utils` 校验拉齐、`Networks_Manager` `AbortSignal`、`Users_Proxy` 表单 `RpcRequestOptions` 透传、`AuthController` `silentToast`/结构化 `field` 及游客 `SessionToken -> SilentLogin` 双级自动重登兜底、`GameConfigs_Provider` + `NetworkStore` + `AppCore` 启动及 WS 重连后 `/api/bootstrap` 刷新与温和升级提示闭环）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-30 `/grill-me` 6 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5B / 6A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（Externals `4ec80997e` / Server `35745121` + `73a09d14` / Client `b3649cbc` + `be27e5ed` + 本次 Phase 4 验收回写；详见 §8）。
>
> **前置基线**：`0A`～`0E-4c2`、`0D-1`～`0D-6b2` 已全部完成（Client `914f2a46` / Server `c1e2cc05` / Externals `bb8e78ed2`）。
>
> **后续关联路线**：完成本单 Phase 1–4 并验收通过后，即可直接执行 `npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react` 启动 React-First 最小壳与垂直切片迁移。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（7 项）

基于三仓当前源码核实（基线 Client `914f2a46` / Server `c1e2cc05` / Externals `bb8e78ed2`），在启动 `npm install react` 及 React-First 高频发版周期前，仍存在以下 7 项高价值确定性缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **服务端真实 IP 可伪造、WS 握手未校验 `Origin` 且无全局/单 IP 连接上限、HTTP 缺安全头与 JSON 压缩** | [NetClientConnection.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetClientConnection.cs#L71-L99) 在 `!isDevelop` 时盲信 `CF-Connecting-IP`；[NetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs#L215-L248) 接受 WS 升级前未校验 `Origin` 且无连接总数/单 IP 上限；[Program.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Program.cs#L1-L105) 与 [NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs#L1-L60) 未配置基础安全响应头与 JSON 响应压缩 | 绕过代理直连源站可伪造 IP 规避 `/api/*` 限流与注册冷却；第三方网页可跨站建 WS 连接；异常重连风暴缺少连接硬上限保护；HTTP 响应缺标准安全头与文本压缩。 |
| 2 | **`/api/bootstrap` 缺乏版本协商字段，且客户端重连不刷新** | Server [HttpBootstrapAndConfigService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L30-L36) 仅返回 `{ schemaVersion, serverVersion, latestConfigVersion, serverTimestamp, configHashes }`；Client [Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts#L17-L23), [L345-L415](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts#L345-L415) 与 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L288-L324), [L947-L964](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L947-L964) 仅在启动期拉一次，WS 重连成功后不刷新也无客户端版本检查 | 无 URL 路由 SPA 页签常驻周期长；进入 React 渐进重构高频发版期后，若未触发 chunk 404（`vite:preloadError`），老标签页无法感知服务端新配置哈希或最低客户端版本门槛。 |
| 3 | **前后端表单校验规则不一致（昵称 `trim()`、Discord 空串解绑、`guest_` 保留前缀）** | Server [Utils.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/users/Utils.cs#L57-L61), [L121-L128](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/users/Utils.cs#L121-L128) 校验昵称 `trim()`、Discord `trim()` 且 `length is > 0 and <= 25`、并提供 `checkIsGuestUserAccountOrNickname()`；Client [Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Utils.ts#L1-L41) 缺少昵称与 Discord 的 `trim()` 及 `guest_` 辅助函数，且允许 Discord 空串 `""`；Server [GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L376-L408) 已将空串安全视为未绑定 | 昵称带首尾空格时前端放行、服务端拒收；玩家清空 Discord ID 解绑时被服务端拒收；`guest_` 保留前缀逻辑散落在 [AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L140-L157) 等处。 |
| 4 | **`Networks_Manager` 无 `AbortSignal`，`Users_Proxy` 与 `AuthController` 缺少 `silentErrorToast` 透传与结构化 `field`** | [Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L50-L63), [L380-L470](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L380-L470) 无 `AbortSignal`；[Proxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Proxy.ts#L58-L550) 仅 `reqLoginBySessionToken` 透传 `silentErrorToast`；[AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L35-L42), [L131-L138](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L131-L138) `_failValidation()` 硬编码弹全局 Toast 且无 `field` 标识 | 未来 React 表单难以实现“输入框下方行内红字提示（不叠加全局 Toast）”，也无法在组件卸载/防抖切换时取消在途 RPC。 |
| 5 | **游客 `sessionToken` 缺失或过期后断线重连无法通过 `SilentLogin` 兜底** | [AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L502-L546) 的 `attemptAutoRelogin()` 仅检查 `Users_Model.getActiveSessionToken()`；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L947-L964) 重连时若 `activeToken` 缺失或返回 `invalidToken` 即跳过或退回登录页，未利用 `Users_Model.getSelfSilentLoginToken()`（[Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L426-L431)）。服务端 [NmhUserSilentLogin.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserSilentLogin.cs#L33-L47) 与 [GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L805-L870) 已原生支持 `isAutoRelogin=true` | 游客持有非持久化 `sessionToken`，一旦闪断前 `sessionToken` 缺失/过期，常驻无路由 SPA 会卡在“已连接但未认证”或无谓踢回登录页。 |
| 6 | **`StoreForUser.getUserStatistics()` 每次请求全表扫描 `User` 表** | [StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L790-L826) 直接执行 `SELECT onlineTime, registerTime, lastLoginTime FROM User` 并逐行聚合；由 [NmhCommonGetServerStatus.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/misc/NmhCommonGetServerStatus.cs#L33) 每次直调 | React UI 交互更轻更快后，玩家打开服务器状态页的频次上升，无缓存全表扫描会放大数据库负载与并发尖峰。 |
| 7 | **`langTextGenerator` 缺少版本更新确认框三语文案** | [CommonText.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts#L25874-L25878) 末尾为 `A1083`，[L33703-L33707](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts#L33703-L33707) 末尾为 `B1571`；而 [TextType.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/TextType.ts#L121) 与 [L296](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/TextType.ts#L296) 已预留枚举 `A1084` / `A1085` / `B1572` / `B1573` | 遵循“文案单一数据源”原则，需经 `langTextGenerator/publish.bat` 产出正式中/英/西三语文案供版本升级提示消费。 |

> [!NOTE]
> **零协议改动核实**：本单全部改动均不涉及 `CommonProto.proto`、`CommonProto.dll` 或 `src/proto/schema/`。`/api/bootstrap` 为 HTTP JSON 接口，`MsgUserSetDiscordInfo` 的 `discordId` 字段原本即为 `string`，`MsgUserSilentLogin` 已自带 `silentToken` 与 `isAutoRelogin` 字段。

### 1.2 已锁定决策表（2026-12-30，`1A / 2A / 3A / 4A / 5B / 6A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：服务端入口安全与代理拓扑** | **方案 A** | 配置驱动可信代理白名单（`TrustedProxyCidrs` 命中才采信 `CF-Connecting-IP` / `X-Forwarded-For`，否则一律回退 `RemoteIpAddress`）+ WS `Origin` 校验（复用 `HttpOriginPolicy`，支持 `WsAllowedOrigins` 与默认 `true` 的 `AllowMissingWsOrigin` 以兼容 APK/原生端）+ 全局/单 IP WS 连接上限（默认 `5000` / `32`）+ HTTP 基础安全响应头与 JSON 响应压缩（严格排除已预压缩的 `/api/config/*.bin` 与 WS 升级请求）。 |
| **决策 2：`/api/bootstrap` 版本协商与重连刷新** | **方案 A** | 保持 `schemaVersion: 1`，向后兼容扩充 `minClientVersion`（来自 `ServerConfiguration`，空串表示不限制）与 `protocolVersion`（服务端整数常量 `1`）；客户端在启动期及每次 WS 重连成功后（带冷却防抖）刷新 `/api/bootstrap` 并预热变更后的 `configHashes`；`"DEVELOP"` 跳过 `minClientVersion` 校验；正式版 `YY.MMDD.HHMM` 低于 `minClientVersion` 或 `protocolVersion !== 1` 时更新 `NetworkStore` 兼容性字段并单次防重弹刷新确认框（不强行阻断 WS，避免打断未保存的地图编辑器/浏览进度）。 |
| **决策 3：表单校验对齐、`silentErrorToast` 透传与 RPC `AbortSignal`** | **方案 A** | 服务端 `Twgs.Common/src/users/Utils.cs` `checkIsDiscordIdValid` 改为允许空串 `""` 解绑（`(str == str.Trim()) && (str.Length <= 25)`）；客户端 `src/users/Utils.ts` 补齐昵称 `trim()`、Discord `trim()` 与 `checkIsGuestUserAccountOrNickname()`；`src/networks/Manager.ts` `RpcRequestOptions` 增 `signal?: AbortSignal`、`RpcFailureReason` 增 `"aborted"`；`src/users/Proxy.ts` 全部表单写方法追加可选尾部 `options?: Networks_Manager.RpcRequestOptions` 透传 `silentErrorToast`/`signal`/`timeoutMs`；`src/appSessions/AuthController.ts` 表单方法新增可选 `options?: { silentToast?: boolean; signal?: AbortSignal }` 且 `AuthActionResult` 增结构化 `field` 与 `"aborted"` 原因（不传参时旧 Legacy 面板默认行为 100% 不变）。 |
| **决策 4：游客断线重登兜底与服务端统计 TTL 缓存** | **方案 A** | `AuthController.attemptAutoRelogin()` 增加游客 `SilentLogin` 兜底（当 `activeSessionToken` 缺失或 `reqLoginBySessionToken` 返回 `invalidToken` 且持有有效 `silentLoginToken` 时，自动调用 `reqUserSilentLogin(silentToken, true, { silentErrorToast: true })`；若游客凭证失效/被封/已绑定则清理 token 返回 `"invalidToken"` 回登录页，绝不静默新建新游客号；瞬态故障保留 token 返回 `"transientFailure"`）；服务端 `StoreForUser.getUserStatistics()` 增加 60 秒进程内 TTL + 单飞（single-flight）缓存（异常不缓存失败任务，附 `TimeProvider` 注入与测试重置钩子）。 |
| **决策 5：`ErrorText` 拆包与文案来源边界** | **方案 B** | 保留客户端 `src/lang/ErrorText.ts`（53.4 KB）原样不拆；三仓联动在 `../TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts` 新增 4 条正式三语文案（`A1084`、`A1085`、`B1572`、`B1573`），运行 `cmd /c publish.bat` 生成 `src/lang/TextType.ts` 与 `src/lang/CommonText.{0,1,2}.json`（并附 `CommonText` 尚未加载完的极端启动期兜底文案）。 |
| **决策 6：本轮交付边界** | **方案 A（仅落盘施工文档）** | 本轮仅创建本文档，不改三仓源码。后续实施阶段按 Phase 1–4 落地，完成后通过全量测试、守卫与本地 `Twgs.MainServer` + 真实 Chrome 4 场景 E2E 验收，随后直接执行 `npm install react`。 |

### 1.3 明确非目标与红线

- **零 `CommonProto.proto` / `CommonProto.dll` / `src/proto/schema/` 改动**；**零 MySQL 表结构迁移**；**零 Orleans Grain 接口签名改动**。
- **零三份 Barrel 改动**（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts` 导出清单与顺序完全不变）。
- **零 `src/lang/ErrorText.ts`、`.exml`、`AllSkins.json`、`default.res.json`、`index.html`、`package.json`、根 `README.md` 改动**。
- **严格保持** `AppSessions_DomainReadModelRegistry` 注册总数 = **`84` 项**、客户端 Push 监听器 = **`23` 文件 / `97` 条唯一消息**。
- **严格遵守** `inlineConstantMaps` 约束：所有 `Lang_TextType.TextType.{A1084,A1085,B1572,B1573,B0025}` 必须使用静态 3 段式成员访问（严禁别名、解构、动态下标）。
- **严格遵守** `CommonText.ts` 约束：严禁整份读取 `../TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts`（~36.6k 行），仅做精确行范围读写；严禁手改 `src/lang/TextType.ts` 与 `src/lang/CommonText.{0,1,2}.json`。
- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm / NuGet 包；**不修改** `*RoomCreator` / `*WarCreator` 或 `MessageContainer.ts`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 三仓受影响文件精确审计表、Tri-barrel/TDZ 核验、目标架构图与关键时序图

### 2.1 三仓受影响文件精确审计表

| 仓库 | 性质 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| `TinyWarsExternals` | 修改 | [utils/langTextGenerator/src/CommonText.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts#L25874-L25878)<br>（及 [L33703-L33707](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts#L33703-L33707)） | 追加 `A1084`、`A1085`、`B1572`、`B1573` 正式三语文案（`TextType.ts` L121/L296 已预留，无需改） |
| `TinyWarsExternals` | 生成 | `utils/langTextGenerator/dist/*`（经 `publish.bat`） | 编译并自动生成客户端 4 份语言产物 |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs#L1-L21) | 新增 `TrustedProxyCidrs`、`WsAllowedOrigins`、`AllowMissingWsOrigin`、`MinClientVersion` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Common/src/users/Utils.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/users/Utils.cs#L121-L128) | `checkIsDiscordIdValid` 改为允许空串 `""` 解绑（保留 `trim()` 与 `<= 25`） |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Common/src/Stores/StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L790-L826) | `getUserStatistics()` 增加 60s 进程内 TTL + 单飞缓存、异常不缓存与测试注入/重置钩子 |
| `TinyWarsGameServerCs` | 新建 | `Twgs.MainServer/src/Net/TrustedProxyPolicy.cs` | 解析 IPv4/IPv6 CIDR 与单 IP（归一化 IPv4-mapped IPv6），判断 `remoteIp` 是否为受信任代理并忽略非法条目 |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Net/NetClientConnection.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetClientConnection.cs#L71-L99) | `resolveClientIp` 仅在 `!isDevelop && trustedProxyPolicy.isTrusted(remoteIp)` 时解析 `CF-Connecting-IP` / `X-Forwarded-For` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Net/HttpOriginPolicy.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpOriginPolicy.cs#L8-L78) | 新增 `buildAllowedWsOrigins` 与 `tryValidateWsOriginHeader`（支持 `allowMissingOrigin` 配置） |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Net/NetServiceOptions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetServiceOptions.cs#L1-L17) | 新增 `MaxTotalConnections = 5000`、`MaxConnectionsPerIp = 32` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Net/NetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs#L215-L404) | 接入 `TrustedProxyPolicy`、WS `Origin` 校验（403）、原子全局/单 IP 连接槽位预占（503/429）与 `finally` 对称释放 |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Net/HttpBootstrapAndConfigOptions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigOptions.cs#L5-L18) | 新增 `CurrentProtocolVersion = 1` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L30-L36), [L116](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L116), [L161](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L161), [L186-L203](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L186-L203), [L235](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L235) | `BootstrapPayload` 新增 `MinClientVersion` / `ProtocolVersion`；接入 `TrustedProxyPolicy`；移除会与压缩中间件冲突的 JSON 预写 `ContentLength`（保留 `HEAD` 与 `/api/config/*.bin` 既有逻辑） |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L257) | 接入 `TrustedProxyPolicy` 传参至 `resolveClientIp` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Program.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Program.cs#L1-L105)<br>[Twgs.MainServer/src/Net/NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs#L1-L62) | 注册并启用 `AddResponseCompression` / `UseResponseCompression`（Brotli + Gzip，仅 JSON MIME，排除 `/api/config/*.bin` 与 WS）；统一非 WS HTTP 响应附加 `X-Content-Type-Options: nosniff` 与 `Referrer-Policy: strict-origin-when-cross-origin` |
| `TinyWarsGameServerCs` | 扩展测试 | [TestInfrastructure/KestrelTestServer.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs)<br>[ClientIpResolutionTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/ClientIpResolutionTests.cs)<br>`HttpBootstrapAndConfigTests.cs`<br>`NetEndpointAndStartupTests.cs` | 透传新配置字段；覆盖可信代理 CIDR、`/api/bootstrap` 新字段、安全响应头与 Brotli/Gzip 压缩（含 `.bin` 不二次压缩） |
| `TinyWarsGameServerCs` | 新建测试 | `Twgs.MainServer.Tests/UserValidationAndStatsCacheTests.cs`<br>`Twgs.MainServer.Tests/WsOriginAndConnectionLimitTests.cs` | 覆盖 Discord 空串解绑、`getUserStatistics()` TTL + 单飞 + 异常不缓存；WS `Origin`（允许/拒绝/无 Origin 开关）及全局/单 IP 连接上限与异常释放 |
| `TinyWarsClientInVite` | 生成 | `src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json` | 由 `langTextGenerator/publish.bat` 自动生成，严禁手改 |
| `TinyWarsClientInVite` | 修改 | [src/users/Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Constants.ts) / [src/users/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Utils.ts#L1-L41) | `Utils.ts` 补齐昵称 `trim()`、Discord `trim()` 与 `checkIsGuestUserAccountOrNickname()`（`Constants.ts` 核实无须改动） |
| `TinyWarsClientInVite` | 修改 | [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L50-L63), [L120-L126](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L120-L126), [L256-L336](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L256-L336), [L380-L470](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L380-L470) | `RpcFailureReason` 增 `"aborted"`；`RpcRequestOptions` 增 `signal?: AbortSignal`；`PendingRpcEntry` 增 `cleanupAbortListener` 保证全结算路径零监听器泄漏 |
| `TinyWarsClientInVite` | 修改 | [src/users/Proxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Proxy.ts#L39-L550) | 全部表单写方法追加可选尾部 `options?: Networks_Manager.RpcRequestOptions` 透传 `silentErrorToast`/`signal`/`timeoutMs` |
| `TinyWarsClientInVite` | 修改 | [src/appSessions/AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L35-L45), [L131-L162](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L131-L162), [L200-L546](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts#L200-L546) | 导出 `AuthActionField` / `AuthActionOptions`；表单方法透传 `silentToast`/`signal` 与结构化 `field`/`"aborted"`；`attemptAutoRelogin()` 实现 `SessionToken -> SilentLogin` 双级兜底 |
| `TinyWarsClientInVite` | 修改 | [src/gameConfigs/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts#L17-L24), [L168-L212](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts#L168-L212), [L345-L415](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts#L345-L415) | 导出 `CLIENT_PROTOCOL_VERSION = 1`、`compareClientVersion`、`evaluateBootstrapCompatibility`；`fetchHttpBootstrap` 支持 `forceRefresh`/`minIntervalMs` 冷却与变更配置失效预热 |
| `TinyWarsClientInVite` | 修改 | [src/appSessions/NetworkStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NetworkStore.ts#L1-L105) | 快照新增 `clientCompatibilityStatus`、`clientCompatibilityReason`、`requiredMinClientVersion`、`serverProtocolVersion` |
| `TinyWarsClientInVite` | 修改 | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L288-L329), [L501-L580](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L501-L580), [L947-L964](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L947-L964) | 启动与 WS 重连后刷新 `/api/bootstrap`（15s 冷却）、评估兼容性写 `NetworkStore`、单次防重弹 `A1084`/`A1085` 确认框（`B1572`/`B1573`）；`resetForTest()` 对称复位 |
| `TinyWarsClientInVite` | 扩展测试 | `tests/ws-rpc-manager.test.mjs`<br>`tests/auth-controller.test.mjs`<br>`tests/http-bootstrap-and-config.test.mjs`<br>`tests/app-core-bootstrap.test.mjs`<br>`tests/network-lang-store.test.mjs`<br>`tests/session-logout-and-disconnect-recovery.test.mjs` | 详见 §6.1 测试矩阵 |

> [!NOTE]
> 上表中 `src/users/Constants.ts` 仅做核实（无需修改）；Client 侧实改业务源码为 **7 个文件**（`Utils.ts`、`Manager.ts`、`Proxy.ts`、`AuthController.ts`、`Provider.ts`、`NetworkStore.ts`、`AppCore.ts`）。

### 2.2 Tri-barrel 导出顺序、零 TDZ 与既有守卫核验

以下导出行号均已在 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 核实（**三份 Barrel 均零改动**）：

- L6：`export * as Helpers_AppEnv from "./helpers/AppEnv.ts";`
- L26：`export * as AppSessions_NetworkStore from "./appSessions/NetworkStore.ts";`
- L254：`export * as Lang_TextType from "./lang/TextType.ts";`
- L355：`export * as GameConfigs_Provider from "./gameConfigs/Provider.ts";`
- L376：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`
- L451：`export * as Networks_Manager from "./networks/Manager.ts";`
- L574：`export * as Users_Model from "./users/Model.ts";`
- L575：`export * as Users_Proxy from "./users/Proxy.ts";`
- L577：`export * as Users_Utils from "./users/Utils.ts";`
- L578：`export * as AppSessions_AuthController from "./appSessions/AuthController.ts";`

**零 TDZ 保证**：
- `AppSessions_AppCore`（L376）早于 `Networks_Manager`（L451）、`Users_Model`（L574）、`Users_Proxy`（L575）、`Users_Utils`（L577）与 `AppSessions_AuthController`（L578），**严禁**在 `AppCore.ts` 模块顶层读取上述命名空间，全部仅在运行时函数体/回调闭包内访问。
- `GameConfigs_Provider`（L355）仅需在函数体内访问 `Helpers_AppEnv`（L6）或由调用方传入 `currentClientVersion`，无顶层求值依赖。
- `Users_Proxy`（L575）引用 `Networks_Manager`（L451）与 `Users_Model`（L574），均在导出顺序之后，零 TDZ。
- `AppSessions_AuthController`（L578）晚于 `Users_Utils`（L577）、`Users_Proxy`（L575）、`Users_Model`（L574）与 `Networks_Manager`（L451），零 TDZ。

**既有守卫红线清单**：
1. `tests/internal-modules.test.mjs`：三份 Barrel 零改动，零循环顶层求值 / 零 TDZ。
2. `tests/constant-map-inlining.test.mjs`：`AppCore.ts` 中所有 `Lang_TextType.TextType.{A1084,A1085,B1572,B1573,B0025}` 必须保持静态 3 段式访问。
3. `tests/domain-read-models-lifecycle.test.mjs`：`DomainReadModelRegistry` 注册总数严格保持 **`84` 项**。
4. `tests/ws-rpc-manager.test.mjs`：客户端 Push 监听器严格保持 **`23` 文件 / `97` 条唯一 Push**。
5. `tests/infra-egret-boundary.test.mjs`：Core 层严禁引入 `Egret_*`、`Stages_*`、`Ui_*`、`GamePanels_*`。
6. `tests/lang-split-and-error-text.test.mjs`：确保新生成的 `CommonText.{0,1,2}.json` 校验通过且 `ErrorText.ts` 完整性不变。

### 2.3 目标架构拓扑图与关键时序图

```mermaid
flowchart TD
    subgraph ClientEdge["客户端入口 (TinyWarsClientInVite)"]
        AC["AppSessions_AppCore\n(启动/WS 重连 15s 冷却刷新 + 升级提示)"]
        GCP["GameConfigs_Provider\n(CLIENT_PROTOCOL_VERSION=1 + 版本比对)"]
        NS["AppSessions_NetworkStore\n(clientCompatibilityStatus/Reason)"]
        AUTH["AppSessions_AuthController\n(silentToast + field + 双级自动重登)"]
        UP["Users_Proxy + Users_Utils\n(透传 RpcRequestOptions + trim/guest_)"]
        NM["Networks_Manager\n(AbortSignal + 'aborted')"]
    end

    subgraph Externals["词表源 (TinyWarsExternals)"]
        LANG["langTextGenerator\n(A1084/A1085/B1572/B1573)"]
    end

    subgraph ServerEdge["服务端入口 (Twgs.MainServer / Twgs.Common)"]
        MW["Program + NetEndpointExtensions\n(安全响应头 + JSON Brotli/Gzip)"]
        TPP["TrustedProxyPolicy\n(CIDR 白名单 -> CF/XFF -> RemoteIp)"]
        HOP["HttpOriginPolicy\n(HTTP + WS Origin 校验)"]
        WS["NetService\n(MaxTotal=5000 / MaxPerIp=32)"]
        BOOT["HttpBootstrapAndConfigService\n(/api/bootstrap + minClientVersion/protocolVersion)"]
        STATS["StoreForUser.getUserStatistics\n(60s TTL + 单飞防击穿)"]
        UUTILS["Twgs.Common.Users.Utils\n(Discord 允许空串解绑)"]
    end

    LANG -->|"publish.bat"| AC
    AC -->|"fetchHttpBootstrap"| GCP
    GCP -->|"GET /api/bootstrap"| MW
    AC --> NS
    MW --> BOOT
    MW --> WS
    TPP --> BOOT
    TPP --> WS
    HOP --> WS
    AUTH --> UP
    UP --> NM
    NM -->|"WS tw-rpc-v1"| WS
    WS --> STATS
    WS --> UUTILS
```

```mermaid
sequenceDiagram
    participant WS as "Twgs.MainServer (NetService)"
    participant NM as "Networks_Manager"
    participant AC as "AppSessions_AppCore"
    participant GCP as "GameConfigs_Provider"
    participant NS as "AppSessions_NetworkStore"
    participant AUTH as "AppSessions_AuthController"
    participant UP as "Users_Proxy"

    Note over WS,NM: 场景：WS 闪断后重连成功
    WS-->>NM: "onopen (tw-rpc-v1 通过 Origin 与连接上限校验)"
    NM-->>AC: "dispatch NetworkConnected"

    par 并行 1：刷新 /api/bootstrap（15s 冷却）
        AC->>GCP: "fetchHttpBootstrap({ minIntervalMs: 15_000 })"
        GCP->>WS: "GET /api/bootstrap (Accept-Encoding: br, gzip)"
        WS-->>GCP: "200 JSON (minClientVersion, protocolVersion, configHashes)"
        GCP->>GCP: "若 configHashes 变化 -> 失效对应 GameConfigResource 并允许预热"
        AC->>GCP: "evaluateBootstrapCompatibility(info, clientVersion)"
        alt 命中 minClientVersion 或 protocolVersionMismatch
            AC->>NS: "updateState(clientCompatibilityStatus='updateRecommended')"
            AC->>AC: "单次防重弹刷新确认框 (B0025 + A1084/A1085 + B1572/B1573)"
        else 兼容 (或 DEVELOP 跳过 minClientVersion)
            AC->>NS: "updateState(clientCompatibilityStatus='ok')"
        end
    and 并行 2：游客双级自动重登兜底
        AC->>AUTH: "attemptAutoRelogin()"
        alt 存在 activeSessionToken
            AUTH->>UP: "reqLoginBySessionToken(token, true, { silentErrorToast: true })"
            UP-->>AUTH: "若返回 invalidToken 则继续降级检查 silentLoginToken"
        end
        alt 无 activeSessionToken 或已 invalidToken，且存在 silentLoginToken（非正式账号）
            AUTH->>UP: "reqUserSilentLogin(silentToken, true, { silentErrorToast: true })"
            alt 成功
                UP-->>AUTH: "ok -> 写入新 sessionToken -> 返回 'succeeded'"
            else 凭证失效 / 被封 / 已绑定
                UP-->>AUTH: "清 localStorage & 内存 silentLoginToken -> 返回 'invalidToken'"
                AC->>AC: "_resetToLogin() (绝不传 null 静默新建新游客)"
            else 瞬态故障 / 断网 / 限流
                UP-->>AUTH: "保留 silentLoginToken -> 返回 'transientFailure'"
            end
        end
    end
```

---

## 3. 改造项 1（`TinyWarsExternals`）：`langTextGenerator` 补齐 4 条版本更新三语文案（决策 5B）

### 3.1 新增文案明细（`TextType.ts` L121 / L296 已预声明，仅编辑 `CommonText.ts`）

在 [CommonText.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts#L25874-L25878) 的 `[TextType.A1083]` 后追加 `A1084`–`A1085`，在 [L33703-L33707](file:///d:/Project/TinyWars/TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts#L33703-L33707) 的 `[TextType.B1571]` 后追加 `B1572`–`B1573`：

| TextType | 用途 | 中文（0） | 英文（1） | 西班牙语（2） |
| :--- | :--- | :--- | :--- | :--- |
| `A1084` | 客户端低于 `minClientVersion` 提示正文 | `检测到新版本客户端，为获得最佳体验并避免异常，建议刷新页面更新。` | `A new client version is available. Please refresh the page to update.` | `Hay una nueva versión del cliente disponible. Actualiza la página para continuar.` |
| `A1085` | `protocolVersion` 不匹配提示正文 | `当前页面与服务器协议版本不一致，建议刷新页面以继续正常使用。` | `Your page protocol version does not match the server. Please refresh the page to update.` | `La versión del protocolo no coincide con el servidor. Actualiza la página para continuar.` |
| `B1572` | 确认更新按钮 | `立即刷新` | `Refresh` | `Actualizar` |
| `B1573` | 取消暂不刷新按钮 | `稍后` | `Later` | `Más tarde` |

> [!CAUTION]
> **读取与生成约束**：严禁整份读取 `CommonText.ts`（~36.6k 行），仅使用精确行范围读取与编辑。修改后在 `../TinyWarsExternals/utils/langTextGenerator` 执行 `cmd /c publish.bat` 重新生成 `../TinyWarsClientInVite/src/lang/TextType.ts` 与 `src/lang/CommonText.{0,1,2}.json`，严禁手改生成产物。

---

## 4. 改造项 2（服务端 `TinyWarsGameServerCs`）：入口安全、`/api/bootstrap` 版本协商、Discord 解绑与统计缓存（决策 1A / 2A / 3A / 4A）

### 4.1 [ServerConfiguration.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs)

新增 4 个带安全默认值的可选配置属性（完全向后兼容现有 `appsettings*.json`）：

```csharp
public string[] TrustedProxyCidrs     { get; init; } = [];
public string[] WsAllowedOrigins      { get; init; } = [];
public bool     AllowMissingWsOrigin  { get; init; } = true;
public string   MinClientVersion      { get; init; } = string.Empty;
```

> [!WARNING]
> **生产运维配置提醒**：若生产流量经过 Cloudflare 或本机 Nginx/Caddy 反向代理，上线时**必须**将实际反代上一跳网段/IP（例如 Cloudflare 官方 IPv4/IPv6 CIDR 或 `127.0.0.1/32`）显式填入 `TrustedProxyCidrs`；若漏配，所有经过反代的玩家都会被识别为同一个代理 IP，从而触发 `/api/*`、WS 单 IP 上限与注册冷却的大面积 `429` 误杀。

### 4.2 新建 `Twgs.MainServer/src/Net/TrustedProxyPolicy.cs` 与改造 [NetClientConnection.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetClientConnection.cs#L71-L99)

1. **`TrustedProxyPolicy` 设计**：
   - `public static TrustedProxyPolicy create(IEnumerable<string>? cidrs, ILogger logger)`：
     - 支持标准 IPv4/IPv6 CIDR（如 `127.0.0.1/32`、`10.0.0.0/8`、`2400:cb00::/32`）与单 IP（自动补 `/32` 或 `/128`）；
     - 统一归一化 IPv4-mapped IPv6（`ip.IsIPv4MappedToIPv6 ? ip.MapToIPv4() : ip`）；
     - 对空白、格式非法或前缀长度越界的条目记录 `LogWarning` 并跳过，不中断启动。
   - `public static readonly TrustedProxyPolicy Empty`（默认不信任任何代理，直连源站安全兜底）。
   - `public bool isTrusted(IPAddress? remoteIp)`：将 `remoteIp` 归一化后逐段按位前缀匹配；`null` 或空规则集返回 `false`。
2. **`NetClientConnection.resolveClientIp` 改造**：
   - 新增接收 `TrustedProxyPolicy` 与 `xForwardedForValues` 的重载：
     ```csharp
     public static string resolveClientIp(
         HttpContext        context,
         bool               isDevelop,
         TrustedProxyPolicy trustedProxyPolicy
     ) => NetClientConnection.resolveClientIp(
         context.Connection.RemoteIpAddress,
         context.Request.Headers["CF-Connecting-IP"],
         context.Request.Headers["X-Forwarded-For"],
         isDevelop,
         trustedProxyPolicy
     );
     ```
   - 解析优先级（仅当 `!isDevelop && trustedProxyPolicy.isTrusted(remoteIp)` 时才读转发头，否则一律返回规范化 `remoteIp`）：
     1. 优先取 `CF-Connecting-IP`（取首个逗号前段落、`.Trim()`、含 `.` 或 `:` 且 `IPAddress.TryParse` 成功则归一化返回）；
     2. 回退 `X-Forwarded-For`（按逗号拆分为候选 IP 列表，从**右向左**跳过仍命中 `trustedProxyPolicy.isTrusted(...)` 的已知反代跳，取第一个非可信有效 IP；若全部都可信则回退首个有效 IP）；
     3. 均无效则回退规范化 `remoteIp`。
   - 保留旧 3 参签名（仅用于兼容或按 `Empty` / 显式重载迁移，推荐直接委托新重载并同步更新 `ClientIpResolutionTests.cs`）。
   - 同步更新全部 **4 处**调用点：
     - [NetService.cs:220](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs#L220)
     - [HttpBootstrapAndConfigService.cs:161](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L161) 与 [L235](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs#L235)
     - [ClientErrorReportService.cs:257](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L257)

### 4.3 [HttpOriginPolicy.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpOriginPolicy.cs) + [NetServiceOptions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetServiceOptions.cs) + [NetService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs#L215-L404)

1. **`HttpOriginPolicy.cs`**：
   - 新增 `buildAllowedWsOrigins(ServerConfiguration configuration, ILogger logger)`：复用 `buildAllowedOrigins(configuration, logger)` 并合并 `configuration.WsAllowedOrigins`。
   - 新增 `tryValidateWsOriginHeader(StringValues originValues, HashSet<string> allowedOrigins, bool isDevelop, bool allowMissingOrigin)`：
     - 若 `originValues.Count == 0` 或仅含空白串：返回 `isDevelop || allowMissingOrigin`；
     - 若存在非空 `Origin` 头：沿用现有 `tryValidateOriginHeader` 严格语法与规范化域名校验（拦截 `null`、末尾 `/`、查询串、多头拼接、非白名单域名；`isDevelop` 下额外放行 loopback）。
2. **`NetServiceOptions.cs`**：
   - 新增并由 `NetService` 构造函数校验 `> 0`：
     ```csharp
     public int MaxTotalConnections { get; init; } = 5000;
     public int MaxConnectionsPerIp { get; init; } = 32;
     ```
3. **`NetService.cs`**：
   - 构造时初始化 `_trustedProxyPolicy` 与 `_allowedWsOrigins`（从 `_serverConfiguration` 构建）及 `_connectionLimitLock` + `_connectionCountByIp = new Dictionary<string, int>(StringComparer.Ordinal)` + `_totalReservedConnections`。
   - `handleWebSocketRequestAsync(HttpContext context)` 严格校验顺序：
     1. `!this.isAcceptingConnections` → `503 Service Unavailable`；
     2. `clientIp = NetClientConnection.resolveClientIp(context, _serverConfiguration.IsDevelop, _trustedProxyPolicy)`；
     3. `!HttpOriginPolicy.tryValidateWsOriginHeader(context.Request.Headers.Origin, _allowedWsOrigins, _serverConfiguration.IsDevelop, _serverConfiguration.AllowMissingWsOrigin)` → 记录警告并返回 `403 Forbidden`；
     4. `!context.WebSockets.WebSocketRequestedProtocols.Contains(RpcSubProtocol, StringComparer.Ordinal)` → `426 Upgrade Required`；
     5. **原子预占全局与单 IP 连接槽位**（在 `_connectionLimitLock` 内）：
        - 若 `_totalReservedConnections >= _options.MaxTotalConnections` → `503 Service Unavailable`；
        - 若 `clientIp` 当前计数 `>= _options.MaxConnectionsPerIp` → `Retry-After: 5` + `429 Too Many Requests`；
        - 否则同时递增 `_totalReservedConnections` 与 `_connectionCountByIp[clientIp]`。
     6. 使用外层 `try { using var webSocket = await context.WebSockets.AcceptWebSocketAsync(...); ... } finally { releaseConnectionSlot(clientIp); }`，确保即便 `AcceptWebSocketAsync` 抛错也会精确归还槽位；`_connectionCountByIp[clientIp]` 归零时立即 `Remove(clientIp)` 防字典无限增长。

### 4.4 [Program.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Program.cs) & [NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs)（安全响应头与 JSON 压缩）

1. **安全响应头**：在 `NetEndpointExtensions.mapWebSocketEndpoint` 最外层（非 WS 响应路径，即 `!context.WebSockets.IsWebSocketRequest` 或 `app.Use` 中在 `context.Response.OnStarting` 写入）附加：
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - 确保 `/healthz`、`/api/bootstrap`、`/api/config/*.bin`、`/api/client-error`、400/403/404/429/503 响应均包含上述头部。
2. **HTTP 响应压缩**：
   - 在 `Program.cs`（以及 `KestrelTestServer.cs` 对应测试宿主）注册：
     ```csharp
     builder.Services.AddResponseCompression(options => {
         options.EnableForHttps = true;
         options.Providers.Add<BrotliCompressionProvider>();
         options.Providers.Add<GzipCompressionProvider>();
         options.MimeTypes = ["application/json"];
     });
     ```
   - 在 `mapWebSocketEndpoint` 中 `app.UseWebSockets(...)` 之前调用 `app.UseResponseCompression()`（若未注册服务则安全跳过，防老测试直调扩展方法报 `InvalidOperationException`；或统一在 `KestrelTestServer` 注册）。
   - **避免双重压缩与长度冲突**：
     - `/api/config/*.bin` 使用 `application/octet-stream` 且手动写入 `Content-Encoding: gzip`，天然不会被压缩中间件二次处理；
     - `/api/bootstrap` 与 `/healthz` 为 `application/json`，**不得**预先写入未压缩的 `response.ContentLength = bytes.Length`（在 `HEAD` 请求下可按未压缩返回或留空，在压缩生效的 `GET` 下由中间件设置正确的 `Content-Encoding` 与长度）。

### 4.5 [HttpBootstrapAndConfigOptions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigOptions.cs) & [HttpBootstrapAndConfigService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs)

1. `HttpBootstrapAndConfigOptions` 新增：
   ```csharp
   public const int CurrentProtocolVersion = 1;
   ```
2. `BootstrapPayload`（保持 `SchemaVersion = 1`，`CamelCase` 序列化）扩充两个向后兼容字段：
   ```csharp
   private sealed record BootstrapPayload(
       int                              SchemaVersion,
       string                           ServerVersion,
       string                           LatestConfigVersion,
       long                             ServerTimestamp,
       SortedDictionary<string, string> ConfigHashes,
       string                           MinClientVersion,
       int                              ProtocolVersion
   );
   ```
   其中 `MinClientVersion = configuration.MinClientVersion?.Trim() ?? string.Empty`，`ProtocolVersion = HttpBootstrapAndConfigOptions.CurrentProtocolVersion`。

### 4.6 [Twgs.Common/src/users/Utils.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/users/Utils.cs#L121-L128)（Discord 空串解绑对齐）

将 `checkIsDiscordIdValid` 改为允许空串 `""` 解绑：

```csharp
public static bool checkIsDiscordIdValid(string str) {
    if (str != str.Trim()) {
        return false;
    }

    return str.Length <= 25;
}
```

- 核实：[GrainUser.cs:376-408](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L376-L408) 在消费 Discord ID 时均使用 `ulong.TryParse(discordInfo.DiscordId, out var discordId)`，空串天然视为未绑定，零副作用。
- `checkIsNicknameValid`（L57–58）与 `checkIsGuestUserAccountOrNickname`（L60–61）保持现有契约不变。

### 4.7 [Twgs.Common/src/Stores/StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L790-L826)（`getUserStatistics()` 60s TTL + 单飞缓存）

- 缓存条目：`private readonly record struct CachedUserStatistics(UserStatisticsSnapshot Value, DateTimeOffset ExpiresAtUtc);`（`UserStatisticsSnapshot` = `(int totalAccounts, uint totalOnlineTime, int[] newAccounts, int[] activeAccounts)`，返回前对 `newAccounts`/`activeAccounts` 复制防调用方原地篡改缓存）。
- 缓存有效期：`private static readonly TimeSpan UserStatisticsCacheTtl = TimeSpan.FromSeconds(60);`。
- 单飞协调：在 `_userStatsCacheLock` 内判断：
  1. 若 `_cachedUserStats` 非空且 `now < _cachedUserStats.Value.ExpiresAtUtc`，直接返回副本；
  2. 若 `_inFlightUserStatsTask` 非空，直接复用并 `await` 同一在途任务（防并发击穿）；
  3. 否则创建并登记 `_inFlightUserStatsTask = fetchAndCacheUserStatisticsAsync()`；在 `finally` 中仅当 `_inFlightUserStatsTask == currentTask` 时置 `null`；**仅在查询成功时写入 `_cachedUserStats`**（异常绝不缓存）。
- 测试接缝（`internal static`）：允许注入 `TimeProvider` 与查询委托，提供 `resetUserStatisticsCacheForTest()`。

---

## 5. 改造项 3（客户端 Core `TinyWarsClientInVite`）：校验对齐、RPC `AbortSignal`、表单透传、游客双级重登与 `/api/bootstrap` 刷新（决策 2A / 3A / 4A）

### 5.1 [src/users/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Utils.ts#L1-L41)

1. `checkIsNicknameValid` 补齐首尾空格校验：
   ```ts
   export function checkIsNicknameValid(str: AuxiliaryTypes_AuxiliaryTypes.Undefinable<string>): boolean {
       return (typeof str === "string")
           && (str === str.trim())
           && (str.length >= 4)
           && (str.length <= 20);
   }
   ```
2. `checkIsDiscordIdValid` 补齐首尾空格校验（保持允许 `""` 解绑）：
   ```ts
   export function checkIsDiscordIdValid(str: string): boolean {
       return (str === str.trim())
           && (str.length <= 25);
   }
   ```
3. 新增并导出与服务端完全对齐的保留前缀函数：
   ```ts
   export function checkIsGuestUserAccountOrNickname(str: AuxiliaryTypes_AuxiliaryTypes.Undefinable<string>): boolean {
       return (typeof str === "string")
           && (str.length >= 6)
           && (str.slice(0, 6).toLowerCase() === "guest_");
   }
   ```

### 5.2 [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts)

1. `RpcFailureReason` 新增 `"aborted"`。
2. `RpcRequestOptions` 新增 `readonly signal?: AbortSignal;`。
3. `PendingRpcEntry` 新增 `cleanupAbortListener : (() => void) | null;`。
4. 在 `request()` 中：
   - 分配 `requestId` / 发送前若 `options?.signal?.aborted === true`，直接返回 `Promise.resolve({ ok : false, reason : "aborted" })`（不发包、不弹 Toast、不占超时器）；
   - 创建统一的 `finalizeEntry(entry, result)` 内部逻辑（同时在超时、`_settleAllPendingRpc`、`_handleRpcResponse`、`sendFrame` 抛错、`abort` 事件 5 条路径调用），保证对称执行 `clearTimeout` + `entry.cleanupAbortListener?.()` + `_pendingRpcMap.delete(requestId)` + `resolve(result)`，**零事件监听器泄漏**；
   - 若 `options?.signal` 存在且支持 `addEventListener`，注册 `{ once: true }` 的 `"abort"` 监听并存入 `cleanupAbortListener`。
   - 特别注意：若在途请求被 `abort` 后服务端仍回包，`_handleRpcResponse` 命中 `_pendingRpcMap.get(requestId) == null` 按既有“忽略未知或迟到响应”语义安全丢弃（不弹 Toast）。

### 5.3 [src/users/Proxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Proxy.ts)

为全部表单/用户写接口增加可选尾部参数 `options?: Networks_Manager.RpcRequestOptions` 并透传至 `Networks_Manager.request`（保留既有默认 `timeoutMs` 且允许 `options` 覆盖）：

- `reqLogin(..., options?)`
- `reqLoginBySessionToken(sessionToken, isAutoRelogin, options?: Networks_Manager.RpcRequestOptions & { readonly isPersistent?: boolean })`
- `reqUserSilentLogin(silentToken, isAutoRelogin, options?)`
- `reqUserCompleteAccount(account, rawPassword, nickname, options?)`
- `reqUserRegister(account, rawPassword, nickname, options?)`
- `reqSetNickname(nickname, options?)`
- `reqSetDiscordInfo(discordInfo, options?)`
- `reqUserSetPassword(oldRawPassword, newRawPassword, options?)`
- `reqUserSetSettings(userSettings, options?)`
- `reqUserSetMapRating(normalMapId, rating, options?)`
- `reqUserSetRelation(targetUserId, isFollow, isBlock, options?)`
- `reqUserModifyFavoriteReplayIdArray(addIdArray, deleteIdArray, options?)`
- `reqSetAvatarId(avatarId, options?)`
- `reqSetMapEditorAutoSaveTime(time, options?)`
- `reqUserSetCoBgmSettings(coCategoryId, bgmCodeArray, options?)`
- `reqUserSetSceneBgmSettings(settings, options?)`
- `reqUserSetShowMedalIdArray(showMedalIdArray, options?)`
- `reqUserRequestEmailVerificationCode(address, options?)`（默认 `timeoutMs: 60_000`，`{ timeoutMs: 60_000, ...options }`）
- `reqUserVerifyEmail(code, options?)`
- `reqUserRequestPasswordVerificationCode(account, options?)`（默认 `timeoutMs: 60_000`，`{ timeoutMs: 60_000, ...options }`）
- `reqUserResetPasswordWithEmail(code, account, newRawPassword, options?)`

> [!NOTE]
> 不传 `options` 时行为与改造前 100% 一致，所有 Legacy 调用方零改动。

### 5.4 [src/appSessions/AuthController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AuthController.ts)

1. **结构化错误字段与 `silentToast` / `signal` 透传**：
   ```ts
   export type AuthActionField =
       | "account"
       | "password"
       | "confirmPassword"
       | "oldPassword"
       | "newPassword"
       | "nickname"
       | "verificationCode";

   export type AuthActionOptions = {
       readonly silentToast? : boolean;
       readonly signal?      : AbortSignal;
   };

   export type AuthActionResult =
       | { readonly ok: true }
       | {
           readonly ok              : false;
           readonly reason          : "validation" | "cooldown" | "noSavedSession" | "inFlight" | "serverError" | "network" | "aborted";
           readonly field?          : AuthActionField;
           readonly validationText? : string;
           readonly errorCode?      : Utils_ServerErrorCode.ServerErrorCode;
       };
   ```
   - `_failValidation(text, field, options?)`：仅在 `options?.silentToast !== true` 时调用 `UiBridges_AppUiBridge.showToast(text)`。
   - `_validateAccountPasswordNickname` 改为复用 `Users_Utils.checkIsGuestUserAccountOrNickname`，并精确返回 `"account"` / `"password"` / `"confirmPassword"` / `"nickname"`。
   - `loginWithPassword` / `loginWithSavedSession` / `loginAsGuest` / `registerAndLogin` / `completeAccount` / `changePassword` / `requestPasswordResetCode` / `resetPasswordWithEmail` 全部追加可选尾部 `options?: AuthActionOptions`：
     - 将 `{ silentErrorToast: options?.silentToast, signal: options?.signal }` 透传给 `Users_Proxy`；
     - `res.reason === "aborted"` 时返回 `{ ok: false, reason: "aborted" }`（且复位 `phase` 为 `Users_Model.getIsLoggedIn() ? "authenticated" : "idle"`，不污染 `lastErrorCode`）；
     - 保留 `registerAndLogin` 等既有默认 Toast 行为（仅 `silentToast: true` 时静默）。
2. **`attemptAutoRelogin()` 双级自动重登兜底（`SessionToken -> SilentLogin`）**：
   - 保持 `_isAutoRelogging || Users_Model.getIsLoggedIn()` 早退 `"skipped"`。
   - **第一级（持久/常规 `sessionToken`）**：若 `activeToken = Users_Model.getActiveSessionToken()` 非空，先调用 `Users_Proxy.reqLoginBySessionToken(activeToken, true, { silentErrorToast: true, isPersistent })`：
     - `ok` → `"succeeded"`；
     - 非 `invalidToken`（瞬态网络/限流/超时/abort）→ `"transientFailure"`（**严禁**降级清 token 或误走游客）；
     - `invalidToken` → 按既有逻辑清理失效 `SavedSessionToken` / `SavedSessionAccount` / `clearActiveSession()`，**先不立刻返回 `"invalidToken"`**，继续进入第二级判断是否为持有 `silentLoginToken` 的游客。
   - **第二级（游客 `silentLoginToken` 兜底）**：当 `(activeToken == null) || firstStageInvalidToken` 时，检查：
     - `const silentToken = Users_Model.getSelfSilentLoginToken();`
     - `const isFormalAccount = Users_Model.getSelfAccount() != null;`
     - 若 `!silentToken || isFormalAccount`，返回 `firstStageInvalidToken ? "invalidToken" : "skipped"`。
     - 否则调用 `Users_Proxy.reqUserSilentLogin(silentToken, true, { silentErrorToast: true })`：
       - `ok` → `"succeeded"`（`Users_Model.updateOnMsgUserSilentLogin` 自动写入新 `activeSessionToken`）；
       - 命中失效/被封/已绑定错误码集合（`ExeUserSilentLogin_0001`/`0002`/`0003`、`GrainUser_ExeUserSilentLogin_0000`/`0001`/`0002`）→ 清理 `LocalData_Storage.clearSilentLoginToken()`、`Users_Model.setSelfSilentLoginToken(null)`、`Users_Model.clearActiveSession()`，返回 `"invalidToken"`（绝不传 `null` 静默新建新游客）；
       - 其余瞬态失败（网络/超时/限流/`ExeUserSilentLogin_0000`）→ **保留** `silentLoginToken`，返回 `"transientFailure"`。

### 5.5 [Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts)、[NetworkStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NetworkStore.ts) 与 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)

1. **`GameConfigs_Provider`**：
   - 导出常量：`export const CLIENT_PROTOCOL_VERSION = 1;`。
   - `HttpBootstrapInfo` 向后兼容扩充两个可选字段（解析时若老服务端未返回则归一化为 `minClientVersion: ""`、`protocolVersion: null`）：
     ```ts
     readonly minClientVersion : string;
     readonly protocolVersion  : number | null;
     ```
     - 若服务端返回 `minClientVersion` 必须为 `string`（否则视为 schema 无效）；若返回 `protocolVersion` 必须为正安全整数（否则视为 schema 无效）。
   - 导出纯函数 `compareClientVersion(current: string, required: string): -1 | 0 | 1 | null`：
     - 规范解析 `YY.MMDD.HHMM` 三段数值（正则 `/^(\d+)\.(\d+)\.(\d+)$/`），逐段数值比较；任一侧格式不匹配（含 `"DEVELOP"`、`""`）返回 `null`（安全不误报）。
   - 导出纯函数 `evaluateBootstrapCompatibility(bootstrapInfo: HttpBootstrapInfo | null, currentClientVersion: string): ClientCompatibilityResult`：
     - 若 `bootstrapInfo == null`：返回 `"ok"`（原因 `"none"`）；
     - 优先级 1：若 `(bootstrapInfo.protocolVersion != null) && (bootstrapInfo.protocolVersion !== CLIENT_PROTOCOL_VERSION)` → 返回 `"updateRecommended"`，原因 `"protocolVersionMismatch"`（即使 `"DEVELOP"` 也提示，防止联调期协议版本错配）；
     - 优先级 2：若 `currentClientVersion !== "DEVELOP"` 且 `bootstrapInfo.minClientVersion.length > 0` 且 `compareClientVersion(currentClientVersion, bootstrapInfo.minClientVersion) === -1` → 返回 `"updateRecommended"`，原因 `"minClientVersion"`；
     - 其余返回 `"ok"`（原因 `"none"`）。
   - `fetchHttpBootstrap(options?: { readonly timeoutMs?: number; readonly forceRefresh?: boolean; readonly minIntervalMs?: number })`：
     - 若已有 `_bootstrapInFlight` 直接复用单飞 Promise；
     - 记录 `_lastBootstrapFetchCompletedAtMs`；当 `!options?.forceRefresh && (options?.minIntervalMs ?? 0) > 0` 且距上次成功拉取未满 `minIntervalMs` 时，直接返回现有 `_bootstrapInfo`（零重复请求）；
     - 拉回新 `configHashes` 后，与旧 `_configHashes` 对比：对哈希发生变化且当前在内存缓存中的版本调用 `GameConfigResource.invalidate(version, { clearData: false, refetch: false })`，再由调用方按需 `ensureLoaded(info.latestConfigVersion)`。
     - `resetForTest()` / `_resetBootstrapState()` 清零 `_lastBootstrapFetchCompletedAtMs`。
2. **`AppSessions_NetworkStore`**：
   - 新增类型与快照字段（保持 `Object.is` 结构冻结与 `reset()`）：
     ```ts
     export type ClientCompatibilityStatus = "ok" | "updateRecommended";
     export type ClientCompatibilityReason = "none" | "minClientVersion" | "protocolVersionMismatch";
     ```
     在 `NetworkSnapshot` 追加：
     - `clientCompatibilityStatus : ClientCompatibilityStatus;`（初始 `"ok"`）
     - `clientCompatibilityReason : ClientCompatibilityReason;`（初始 `"none"`）
     - `requiredMinClientVersion  : string | null;`（初始 `null`）
     - `serverProtocolVersion     : number | null;`（初始 `null`）
3. **`AppSessions_AppCore`**：
   - 常量：`BOOTSTRAP_RECONNECT_COOLDOWN_MS = 15_000`。
   - 新增内部辅助 `_applyBootstrapInfo(info)`:
     - 计算 `GameConfigs_Provider.evaluateBootstrapCompatibility(info, Helpers_AppEnv.getClientVersion())` 并写入 `AppSessions_NetworkStore.updateState(...)`；
     - 当 `status === "updateRecommended"` 且 `!_hasNotifiedClientUpdate` 时，置 `_hasNotifiedClientUpdate = true` 并调用 `UiBridges_AppUiBridge.showConfirm`：
       - 标题：`Lang_TextType.TextType.B0025`（未加载兜底 `"Update Available / 发现新版本"`）
       - 正文：`"protocolVersionMismatch"` → `Lang_TextType.TextType.A1085`；`"minClientVersion"` → `Lang_TextType.TextType.A1084`（`CommonText` 未加载时兜底简短双语文本）
       - 确认按钮：`Lang_TextType.TextType.B1572`（点击调 `_idbHealthRuntimeAdapter.reloadPage()`，复用现有可测刷新适配器）
       - 取消按钮：`Lang_TextType.TextType.B1573`（`showButtonClose: true`，取消后不锁死当前界面，状态仍保留于 `NetworkStore` 供未来 React 壳挂载温和常驻横幅）
   - 启动期 `httpBootstrapPromise.then(...)` 中调用 `_applyBootstrapInfo(info)`（需确保 `bootstrapGeneration === _bootstrapGeneration`）并预热 `latestConfigVersion`。
   - `_onNotifyNetworkConnected()` 中额外非阻塞触发 `GameConfigs_Provider.fetchHttpBootstrap({ minIntervalMs: BOOTSTRAP_RECONNECT_COOLDOWN_MS })`：成功后检查 `bootstrapGeneration === _bootstrapGeneration` 并调用 `_applyBootstrapInfo(info)` + `GameConfigResource.ensureLoaded(info.latestConfigVersion)`。
   - `resetForTest()` 对称重置 `_hasNotifiedClientUpdate = false`。

---

## 6. 测试矩阵、防回退守卫与常见踩坑清单

### 6.1 三仓测试矩阵

| 仓库 | 测试文件 | 性质 | 核心覆盖场景 |
| :--- | :--- | :-: | :--- |
| `TinyWarsGameServerCs` | `ClientIpResolutionTests.cs` | 扩展 | `TrustedProxyPolicy`（IPv4/IPv6 CIDR、单 IP、IPv4-mapped IPv6、非法条目忽略告警）；非开发态仅可信代理才信 `CF-Connecting-IP` / `X-Forwarded-For`（多跳右向左跳过可信代理）；非可信直连伪造头一律回退 `RemoteIpAddress`；开发态忽略全部转发头 |
| `TinyWarsGameServerCs` | `WsOriginAndConnectionLimitTests.cs` | 新建 | WS `Origin` 白名单放行、非法第三方 `Origin` 返回 `403`、`AllowMissingWsOrigin=true/false` 对无 `Origin` 头请求的行为、开发态 loopback 放行；全局上限返回 `503`、单 IP 上限返回 `429` + `Retry-After: 5`；断开与 `AcceptWebSocketAsync` 失败后槽位对称归还且字典键清理 |
| `TinyWarsGameServerCs` | `HttpBootstrapAndConfigTests.cs` | 扩展 | `/api/bootstrap` 返回 `minClientVersion` 与 `protocolVersion: 1`；响应含 `X-Content-Type-Options: nosniff`、`Referrer-Policy`；`Accept-Encoding: br` / `gzip` 正确压缩 JSON；`/api/config/*.bin` 不被中间件二次压缩且保持 `ETag` / `304` 语义 |
| `TinyWarsGameServerCs` | `NetEndpointAndStartupTests.cs` | 扩展 | `/healthz` 与 404/400 非 WS 响应包含安全响应头且不影响 WS 升级 |
| `TinyWarsGameServerCs` | `UserValidationAndStatsCacheTests.cs` | 新建 | `checkIsDiscordIdValid` 允许 `""`、拒绝首尾空格及 `>25`；`getUserStatistics()` 60s 内命中缓存、超 60s 刷新、并发单飞只查一次、返回数组防调用方污染、抛异常不缓存失败任务 |
| `TinyWarsClientInVite` | `tests/ws-rpc-manager.test.mjs` | 扩展 | `AbortSignal` 预取消零发包、在途取消返回 `"aborted"` 并清超时器、迟到回包安全忽略、正常结算/超时/断连后监听器对称卸载（`removeEventListener` 次数校验）；既有 23 文件 / 97 条唯一 Push 守卫全绿 |
| `TinyWarsClientInVite` | `tests/auth-controller.test.mjs` | 扩展 | `Users_Utils` 昵称/Discord `trim()` 与 `checkIsGuestUserAccountOrNickname`；`silentToast: true` 跳过本地与 RPC 全局 Toast 且精确返回 `field`；`signal` abort 返回 `"aborted"`；`attemptAutoRelogin()` 游客双级兜底（`activeSessionToken` 缺失/失效 → `SilentLogin` 成功、失效清 token 回 `"invalidToken"`、被封 `GrainUser_ExeUserSilentLogin_0001` 清 token、瞬态保留 token、正式账号绝不触发 `SilentLogin`） |
| `TinyWarsClientInVite` | `tests/http-bootstrap-and-config.test.mjs` | 扩展 | 解析新字段与老服务端缺字段向后兼容、非法 `minClientVersion`/`protocolVersion` 拒收；`compareClientVersion` 边界；`evaluateBootstrapCompatibility`（`"DEVELOP"` 跳过 `minClientVersion`、但命中 `protocolVersionMismatch` 提示）；冷却防抖 `minIntervalMs` 与哈希变更失效旧 `GameConfigResource` |
| `TinyWarsClientInVite` | `tests/network-lang-store.test.mjs` | 扩展 | `NetworkStore` 新增 4 个兼容性字段的默认值、`Object.is` 去重冻结与 `reset()` |
| `TinyWarsClientInVite` | `tests/app-core-bootstrap.test.mjs` | 扩展 | 启动期与 WS 重连后刷新 `/api/bootstrap`（15s 冷却）、单次防重弹 `A1084`/`A1085` 确认框（含 `B1572`/`B1573` 触发 `reloadPage`）、`CommonText` 未加载兜底、`resetForTest()` 复位 |
| `TinyWarsClientInVite` | `tests/session-logout-and-disconnect-recovery.test.mjs` | 扩展 | 回归验证游客 `SilentLogin` 失效返回 `"invalidToken"` 后 `AppCore` 调用 `_resetToLogin()` |
| `TinyWarsClientInVite` | 既有全套守卫 | 复验 | `internal-modules`、`constant-map-inlining`、`domain-read-models-lifecycle`（84 项）、`infra-egret-boundary`、`lang-split-and-error-text` |

### 6.2 常见踩坑清单（7 条）

1. **`ClientIpResolutionTests` 既有生产模式用例适配**：现有 `ResolveClientIp_ProductionKestrel_UsesNormalizedCfConnectingIp_AndFallsBackWhenMissing` 未传 `TrustedProxyCidrs`，改完默认不信任任何代理后会回退 `127.0.0.1`；必须同时覆盖“未配置可信代理时忽略伪造头”与“配置 `127.0.0.1/32` 后采信规范化头”两类断言。
2. **`response.ContentLength` 与 `UseResponseCompression` 冲突**：若在 `/api/bootstrap` 或 `/healthz` 提前把 `response.ContentLength` 设成未压缩字节数，会阻断或破坏 Brotli/Gzip 压缩响应；必须在启用压缩的路径省略预设 `ContentLength`（`/api/config/*.bin` 继续走自己预压缩的 `ETag`/`Content-Length` 分支）。
3. **WS 原子连接计数泄漏**：必须在 `AcceptWebSocketAsync` **之前**于锁内预占槽位，并在最外层 `try / finally` 释放；计数归零时必须从字典移除键，防止长时间运行积累大量空 IP 键。
4. **`StoreForUser.getUserStatistics()` 失败任务缓存污染**：若将抛异常的 `Task` 留在 `_inFlightUserStatsTask` 中，后续请求会连续失败；必须在 `finally` 及时清除 `_inFlightUserStatsTask` 且仅在成功时更新 `_cachedUserStats`。
5. **游客瞬态断线误清 `silentLoginToken`**：仅在命中明确的失效/封禁/已绑定错误码集合时清理 `silentLoginToken`；断网、超时、限流、`ExeUserSilentLogin_0000`（已登录）必须保留 `silentLoginToken`，避免用户因一次网络抖动丢失游客账号。
6. **`CommonText.ts` 严禁整读 & 生成产物严禁手改**：编辑 `../TinyWarsExternals/utils/langTextGenerator/src/CommonText.ts` 时仅读写 L25870–25885 与 L33700–33715 邻近区域，生成后校验客户端 `git diff --stat src/lang/`。
7. **生产部署 `TrustedProxyCidrs` 漏配风险**：上线新服务端前务必在生产 `appsettings` 中确认实际反代 IP/CIDR 已填入 `TrustedProxyCidrs`（若源站直面 Cloudflare 则填 Cloudflare IP 段，若经本机 Nginx 则填 `127.0.0.1/32`）。

---

## 7. 分阶段实施路线与本地 `Twgs.MainServer` + 真实 Chrome 4 场景 E2E 验收方案

### 7.1 实施阶段（Phase 1–4）

- **Phase 1（`TinyWarsExternals`）**：精确编辑 `utils/langTextGenerator/src/CommonText.ts` 追加 `A1084`、`A1085`、`B1572`、`B1573` → 执行 `cmd /c publish.bat` → 验证 `src/lang/TextType.ts` 与 `src/lang/CommonText.{0,1,2}.json` 产出及 `tests/lang-split-and-error-text.test.mjs`。
- **Phase 2（`TinyWarsGameServerCs`）**：依次落地 `ServerConfiguration`、`TrustedProxyPolicy` + `NetClientConnection`、`HttpOriginPolicy` + `NetServiceOptions` + `NetService`、`Program` + `NetEndpointExtensions`、`HttpBootstrapAndConfigOptions` + `HttpBootstrapAndConfigService`、`ClientErrorReportService`、`Twgs.Common.Users.Utils`、`StoreForUser.getUserStatistics` 缓存及全部服务端新/扩单测 → 执行 `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` 与 `dotnet test --no-restore`。
- **Phase 3（`TinyWarsClientInVite`）**：依次落地 `Users_Utils`、`Networks_Manager` `AbortSignal`、`Users_Proxy` 透传、`AuthController`（`silentToast` + `field` + 游客双级重登）、`GameConfigs_Provider` + `NetworkStore` + `AppCore` 刷新与升级提示 → 执行扩展单测、全部静态守卫、`npx eslint .`、`npm run check`、`npm run build`。
- **Phase 4（端到端验收与文档回写）**：启动本地真实 `Twgs.MainServer` + MySQL 与客户端（`vite dev` + `vite preview`），通过 `chrome-devtools-local` MCP（连接 `http://127.0.0.1:9222`）执行下方 4 场景 E2E 并回写 §8：
  1. **`/api/bootstrap` 新字段、安全响应头与压缩验证**：抓取真实响应确认含 `minClientVersion` 与 `protocolVersion: 1`、含 `X-Content-Type-Options: nosniff` 与 `Referrer-Policy`、JSON 走 Brotli/Gzip 压缩，且 `/api/config/*.bin` 保持 `ETag`/`304` 且不双重压缩。
  2. **低版本提示与 `NetworkStore` 闭环**：在本地测试配置或响应拦截下模拟 `minClientVersion` 高于客户端正式版本号，验证单次防重弹刷新确认框（`B0025` + `A1084` + `B1572`/`B1573`）及取消后 `NetworkStore.clientCompatibilityStatus === "updateRecommended"` 不锁死界面；切回 `"DEVELOP"` 验证跳过 `minClientVersion` 检查。
  3. **游客双级自动重登兜底**：游客登录进入大厅后，吊销/清空当前内存 `sessionToken` 并触发 WS 重连，验证客户端自动经 `MsgUserSilentLogin(isAutoRelogin=true)` 无缝恢复在线态而不退回登录页（且控制台无双重错误 Toast）。
  4. **表单校验对齐与 Discord 空串解绑**：端到端验证昵称含首尾空格被客户端拦截（不发无效请求）；登录正式账号绑定 Discord ID 后清空为 `""` 提交，服务端成功接受并持久化清空解绑。

---

## 8. 验收结果记录（2026-12-30）

- **三仓提交基线**：
  - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`（Phase 1：在 `langTextGenerator/src/CommonText.ts` 新增 `A1084`–`A1085`、`B1572`–`B1573` 正式三语文案）。
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`35745121`（Phase 2：可信代理 CIDR、WS `Origin` 与原子连接上限、HTTP 安全头与 JSON 压缩、`/api/bootstrap` 扩充 `minClientVersion`/`protocolVersion`、Discord 空串解绑、`StoreForUser.getUserStatistics()` 60s TTL + 单飞缓存及测试）+ `73a09d14`（生产 `appsettings.json` 配置 Cloudflare `TrustedProxyCidrs`）。
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`5195a062`（设计与施工文档落盘）、`b3649cbc`（Phase 1 生成 `CommonText.{0,1,2}.json`）、`be27e5ed`（Phase 3：客户端校验拉齐、RPC `AbortSignal`、`silentToast`/结构化 `field`、游客双级自动重登兜底及 `/api/bootstrap` 重连刷新与温和升级提示）及本次 Phase 4（验收结果回写）。
- **Phase 1（`TinyWarsExternals` & 客户端多语言产物）**：
  - 核验 `src/lang/TextType.ts`（L1087–1088：`A1084 : 1084`、`A1085 : 1085`；L2675–2676：`B1572 : 2672`、`B1573 : 2673`）与 `src/lang/CommonText.{0,1,2}.json`（key `1084`/`1085`/`2672`/`2673`）全部 4 条中/英/西三语文案均与 §3.1 逐字一致。
  - `tests/lang-split-and-error-text.test.mjs` 通过。
- **Phase 2（`TinyWarsGameServerCs` 构建与测试）**：
  - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`（`0` 警告，`0` 错误，`34.67s`）。
  - `dotnet test Twgs.MainServer.Tests/Twgs.MainServer.Tests.csproj --no-build --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`，**202 / 202** 通过（`0` 失败，`0` 跳过，`11s`）。
- **Phase 3（`TinyWarsClientInVite` 静态守卫、测试与构建）**：
  - `npx eslint src/users/Utils.ts src/networks/Manager.ts src/users/Proxy.ts src/appSessions/AuthController.ts src/gameConfigs/Provider.ts src/appSessions/NetworkStore.ts src/appSessions/AppCore.ts`：exit `0`（`0` 错误，`0` 警告）。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` 错误）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`17.95s`）。
  - 定向 11 文件守卫与 Phase 0D-6c 单测矩阵（`internal-modules`、`constant-map-inlining`、`infra-egret-boundary`、`domain-read-models-lifecycle`、`lang-split-and-error-text`、`ws-rpc-manager`、`auth-controller`、`http-bootstrap-and-config`、`network-lang-store`、`app-core-bootstrap`、`session-logout-and-disconnect-recovery`）：exit `0`，**130 / 130** 通过（`116.60s`）；红线复核：`AppSessions_DomainReadModelRegistry` = **`84`** 项（79 ReadResources / 4 list stores / 1 controller），客户端 Push 监听 = **`23` 文件 / `97` 条唯一消息**。
  - 全量 `npm test`：exit `0`，**1058 / 1058** 通过（`0` 失败，`0` 取消，`0` 跳过，`203.08s`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3234` modules）；产物：`rolldown-runtime-XKyaHtl9.js` `726 B`、`index-B_-katgM.js` `5,095 B`、`board-CKkgOsOD.js` `512,558 B`、`legacy-BGIgLJv_.js` `2,711,790 B`、`core-aSvTiYmx.js` `5,001,267 B`、`AllSkins-BTNAzpvL.json` `1,777,549 B`。
  - `dist/` 静态核验：`BIN_COUNT=0`（零 `.bin` 残留）；`core-aSvTiYmx.js` 中 `TextType.A1084`、`TextType.A1085`、`TextType.B1572`、`TextType.B1573`、`TextType.B0025` 与 `Lang_TextType.TextType` 均 `0` 残留，`hasProtocolVersionMismatch=true`、`hasMinClientVersion=true`。
  - 红线 diff 核验：`git diff --stat 5195a062..HEAD -- src/internal.ts src/internalBoard.ts src/internalLegacy.ts src/lang/ErrorText.ts package.json index.html README.md` 与 `TinyWarsExternals` 的 `CommonProto.proto` diff 均为空。
- **Phase 4（本地真实 `Twgs.MainServer` `DevelopmentA` + MySQL `3306` + `chrome-devtools-local` MCP 4 场景 E2E，零源码改动、零 Token/密码落盘）**：
  - **直接 HTTP 探针（`http://127.0.0.1:4000`）**：`/healthz` `200`（`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`{"status":"ok"}`）；`/api/bootstrap` `Accept-Encoding: gzip` 返回 `200` + `Content-Encoding: gzip`（`218 B`，解压含 `"minClientVersion":"","protocolVersion":1`），`Accept-Encoding: br` 返回 `Content-Encoding: br`；`/api/config/A0000000.bin?h=7f152b6cda25`（`Accept-Encoding: gzip, br`）返回 `200` + `Content-Encoding: gzip`（`34,205 B`，`public, max-age=31536000, immutable`）；弱 `ETag` `If-None-Match` 返回 `304`（`len=0`，保留 `ETag` 与安全响应头）。
  - **场景 1（`/api/bootstrap` 新字段、安全响应头、JSON 压缩与 `/api/config/*.bin` 不二次压缩）**：
    - `vite dev`（`5175`）与 `vite preview`（`4173`）冷启动均捕获 `GET /api/bootstrap`（`200`，`content-encoding: br`，`vary: Accept-Encoding`，`x-content-type-options: nosniff`，`referrer-policy: strict-origin-when-cross-origin`，含 `schemaVersion: 1`、`minClientVersion: ""`、`protocolVersion: 1`）与 `GET /api/config/A0000000.bin?h=7f152b6cda25`（`200`，`content-encoding: gzip`，`content-length: 34205`，`cache-control: public, max-age=31536000, immutable`，`etag: W/"7f152b6cda25..."`，安全响应头齐全）；两环境均 `0` 控制台错误。
  - **场景 2（低版本提示、单次防重、`NetworkStore` 闭环与 `"DEVELOP"` 跳过，重启服务端带 `--TinyWarsGameServerConfigurationDict:DevelopmentA:MinClientVersion=99.1231.2359`）**：
    - `vite dev` 与 `vite preview` 在 `initScript` 锁定 `window.CLIENT_VERSION = "26.0101.0000"` 后均在登录页上方稳定弹出 `CommonConfirmPanel`（标题 `B0025` `Disconnected`、正文 `A1084`、按钮 `B1572` `Refresh` / `B1573` `Later`，双环境截图确认）；`dev` 侧 `NetworkStore` 为 `{ clientCompatibilityStatus: "updateRecommended", clientCompatibilityReason: "minClientVersion", requiredMinClientVersion: "99.1231.2359", serverProtocolVersion: 1 }`；按 `k` 关闭后 UI 未锁死，强制 `fetchHttpBootstrap({ forceRefresh: true })`（`serverTimestamp: 1798639382 → 1798639424`）并断线重连后**未再重复弹窗**（`openBefore: false`, `openAfter: false`，双环境截图确认）。
    - 默认 `"DEVELOP"` 页签在 `dev`/`preview` 均无弹窗（双环境截图确认），`dev` 侧 `NetworkStore` 为 `{ clientCompatibilityStatus: "ok", clientCompatibilityReason: "none", requiredMinClientVersion: "99.1231.2359", serverProtocolVersion: 1 }`。
    - `dev` 侧额外拦截 `/api/bootstrap` 改写 `protocolVersion: 999`：即使 `"DEVELOP"` 亦弹出 `A1085` 确认框（截图确认）且 `NetworkStore.clientCompatibilityReason === "protocolVersionMismatch"`；5 个测试页签均 `0` 控制台错误。
  - **场景 3（游客双级自动重登兜底）**：
    - `vite dev`（`5175`）：创建临时游客 `userId=1000042` 进入大厅后，依次验证清空 `activeSessionToken`（Case 3a）与写入失效 `activeSessionToken`（Case 3b）后断开 WS，均触发 `NetworkDisconnected → NetworkConnected → MsgUserSilentLogin`，无感留在大厅且获发新 token、`toasts: []`、`hasSilentTokenStill: true`（期间重连跨过 15s 冷却同步刷新 `/api/bootstrap`：`serverTimestamp 1798638893 → 1798638920`），截图确认、`0` 控制台错误。
    - `vite preview`（`4173`）：经同浏览器跨源 `postMessage` 内存复用同一游客凭证（零凭证输出/落盘），在真实 UI 点击蓝色 `Guest` 按钮进大厅，随后从 MySQL 删除全部 3 条 `UserSession`（`95`/`96`/`98`）并断开 WS；自动重连（`wsOpens: 1 → 2`）后无感留在大厅（截图确认），MySQL 新签发 `sessionId=99`（`isPersistent=0`），`0` 控制台错误。
  - **场景 4（表单校验拉齐、`silentToast`/`field`/`AbortSignal` 与 Discord 空串解绑）**：
    - `vite dev`（`5175`）：`Users_Utils` 10 项断言全过（昵称/Discord `trim()`、Discord 允许 `""` 拒 `>25`、`guest_` 大小写不敏感）；`AuthController.registerAndLogin` 传入 `" leadSpace"` / `"trailSpace "` 及 `{ silentToast: true }` 均返回 `{ ok: false, reason: "validation", field: "nickname", validationText: "Invalid nickname." }`、`toastDelta: 0`、`sentDelta: 0`；预取消 `AbortSignal` 在 `loginWithPassword` 与 `Users_Proxy.reqSetNickname` 均返回 `{ ok: false, reason: "aborted" }`、`sentDelta: 0`、`toastDelta: 0`；将游客 `1000042` 升级为正式账号 `p0d6c_user1`/`p0d6cNick1` 后验证 Discord 绑定 `"123456789012345678"`（`ok: true`）→ 空串 `""` 解绑（`ok: true`）→ 登出重登确认持久化 `""`（`0` 控制台错误）。
    - `vite preview`（`4173`，真实 `<canvas>` UI）：登录 `p0d6c_user1` 后进入 `Settings`：① `CommonInputPanel`（修改昵称）内置既有 `trimInputText()` 行为，输入 `" badnick "` 后自动 trim 为合法 `"badnick"` 提交（未发送带首尾空格昵称；Core 未 trim 拦截已由上述 `AuthController`/`Users_Utils` 验证）；② `UserSetDiscordInfoPanel`（不自动 trim）输入 `" 123456"` 被前端拦截（`sentDelta: 0`，弹窗保持打开），绑定 `"987654321098765432"`（`sentDelta: 3`）并重开确认已回填（截图确认），清空为 `""` 确认提交（`sentDelta: 3`），刷新并经保存会话重登（`Login Times: 6`）重开面板确认输入框为空仅显示 `"New ID"` 占位符（截图确认）；`0` 控制台错误。
- **清理确认**：
  - 已关闭全部临时 Chrome 标签页（仅保留预存标签页 `4`）；已停止 `Twgs.MainServer`、`vite dev`（`5175`）与 `vite preview`（`4173`）并确认端口 `4000`/`11111`/`30001`/`5175`/`4173` 全部释放（预存 `3306`/`9222` 保持正常）。
  - 已删除 MySQL 临时测试账号 `1000042`（`p0d6c_user1`/`badnick`）及全部关联 `UserSession`（`remainingTempUsers=0`、`remainingTempSessions=0`、`intactSeedAccounts=6`）。
  - 三仓无临时文件、未改动根 `README.md`，`TinyWarsGameServerCs` 与 `TinyWarsExternals` 工作区完全干净。
