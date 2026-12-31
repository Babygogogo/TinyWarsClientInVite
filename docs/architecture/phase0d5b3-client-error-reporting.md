# Phase 0D-5b3：独立客户端错误上报通道、NLog JSONL 异步落盘与 Discord Webhook 冷却告警设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前 **Phase 0D-5b3**（双仓联动：Kestrel 独立 HTTP `POST /api/client-error` 端点、基于 `ClientUrl` + 可选扩展的 `Origin`/CORS 白名单、`CF-Connecting-IP` 真实 IP 令牌桶与全局限流、8 KB 流式硬上限、独立 NLog 异步滚动 JSONL 落盘、可选 Discord Webhook 签名冷却抑制计数告警、客户端纯 Core 模块 `AppSessions_ClientErrorReporter`、接入 4 类错误源 + 预留 React `ErrorBoundary` 接口、移除管理员私聊报错与 `Chat_Constants.Common.MaxErrorLength`，以及双仓单测 + AST 守卫 + 本地真实 `Twgs.MainServer` / Vite / Chrome 四场景 E2E 验收）的精确设计与验收方案。  
> **对齐状态**：已于 2026-12-29 完成双仓只读审计并通过 `/grill-me` 确认全部 6 项核心决策，可直接进入实施。  
> **前置假设**：Phase 0A ~ Phase 0E-3b、[phase0d5a-readonly-limiters-map-brief-and-catalog-chunk-sync.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d5a-readonly-limiters-map-brief-and-catalog-chunk-sync.md)（Phase 0D-5a）、[phase0d5b1-indexeddb-incremental-migration-and-hardening.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d5b1-indexeddb-incremental-migration-and-hardening.md)（Phase 0D-5b1）与 [phase0d5b2-private-slot-and-level-blob-chunk-sync.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d5b2-private-slot-and-level-blob-chunk-sync.md)（Phase 0D-5b2）均已验收通过；后续 **0D-5c**（错误码瘦身、多语言按语种拆包与 `ErrorText` 三语回退）另立文档。

---

## 1. 背景、目标、已确认的 6 项核心决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标

在进入 React + Tailwind 重构之前，对客户端异常上报链路与服务端 Kestrel HTTP 入口进行双仓只读审计，确认存在以下 **4 项结构性缺口**：

1. **报错通道强耦合游戏内管理员私聊**：[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L670-L707) 的 `_showErrorText()` 仍调用 `Chat_Gateway.reqChatAddMessage(..., Chat_Constants.ToCategoryId.Private, Users_Constants.Common.AdminUserId)`，强制要求 `Users_Model.getIsLoggedIn() && NetworkStore.status === "connected"`。接入 React 后，**登录前白屏、WebSocket 建连前/断连中崩溃、动态 chunk 加载失败、`ErrorBoundary` 渲染崩溃**均处于盲区，且线上报错会持续污染 `ChatMessage` 数据库表与管理员私信红点。
2. **缺乏面向 React 的结构化上报 API 与统一防刷内核**：现有报错逻辑内联在 `AppCore.ts` 中（仅接受拼接后的纯文本字符串 `text`），缺少 `kind`、`componentStack`、`errorCode`、`route`、`networkStatus`、`webglState`、`isApk` 等结构化字段，也缺少单会话上限与 UTF-8 字节预算控制；同时 WebGL 上下文不可恢复（`webglUnrecoverable`）与启动资源失败（`CommonText` / `LegacyUi` / `LegacyMain`）尚未接入自动上报。
3. **服务端无独立 HTTP 遥测入口与隔离落盘机制**：[NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs#L13-L31) 目前仅接受 `"/"` 的 WebSocket 升级请求，其余所有路径一律返回 `404`。线上为 **Cloudflare 橙色云代理 → 源站 Kestrel 4001~4005** 的拓扑 1A，具备零运维改动直接在同端口新增轻量 HTTP `POST /api/client-error` 的条件。
4. **残留仅服务于私聊报错的旧符号**：[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L118) 中的 `reportErrorsToAdmin` 及 [chat/Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Constants.ts#L6) 中的 `MaxErrorLength = 2000` 均仅服务于旧管理员私聊上报路径，需在切换时干净收口。

### 1.2 已确认的 6 项核心决策（2026-12-29）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 传输通道 | **方案 1：Kestrel 独立 HTTP `POST /api/client-error`** | JSON 负载，`text/plain;charset=UTF-8` 免预检 + 兼容 `application/json` 与 `OPTIONS` 预检，成功统一返回 `204 No Content`。复用拓扑 1A 同源站端口，**零改动 `CommonProto.proto`、`TinyWarsExternals`、`ServerErrorCode`、`MessageCodes`**，覆盖 WS 建连前/登录前/React 首屏白屏/断线重连全周期。 |
| 2 | 服务端存储与告警 | **方案 2：独立 NLog 异步滚动 JSONL + 可选 Discord Webhook 冷却去重告警** | 主存储写入 `./Logs/client-errors-${shortdate}.jsonl`（NLog `AsyncWrapper` + `final="true"` 与主业务日志/控制台完全隔离，配大小与天数上限），**零 MySQL 表改动、零 DB 写入压力、零 Orleans Silo 耦合**；同时支持可选 Discord Webhook 主动告警，未配置则静默跳过。 |
| 3 | `Origin` / CORS 与防滥用 | **方案 1：白名单默认 `ClientUrl` + 可选扩展 + 多层限流与 8 KB 上限** | 生产（`IsDevelop == false`）校验 `Origin` 白名单（自动包含规范化 `ServerConfiguration.ClientUrl`，并支持可选 `ClientErrorAllowedOrigins: string[]` 供未来 APK WebView 或备用域名免改代码放行），缺失或不匹配返回 `403`；开发（`IsDevelop == true`）放行 `localhost` / `127.0.0.1` / `[::1]`（任意端口）、`ClientErrorAllowedOrigins` 与缺失 `Origin`。叠加真实 IP 令牌桶（复用 `CF-Connecting-IP`）+ 全局 QPS 护栏 + 流式 8 KB 包体硬上限（`413`）+ 严格 JSON Schema 与字段截断（`400`）。 |
| 4 | 客户端模块拆分与采集范围 | **方案 1：独立 Core 模块 `AppSessions_ClientErrorReporter`，暂不侵入 `Main.ts`** | 新建 `src/appSessions/ClientErrorReporter.ts`（登记于 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L372-L373) 中 `AppSessions_AppCore` 之前）。本期接入 `window.onerror`、`unhandledrejection`、WebGL `webglUnrecoverable`、启动资源失败 `bootstrap`，并预留 `reportReactError(error, componentStack?, extra?)` 供未来 React `ErrorBoundary` 复调。**暂不修改 `src/Main.ts`**（遵守 [internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs#L412-L417) 边界约束，极早期入口失败留待 `0E-4` React-First 壳改造收口）。 |
| 5 | Discord Webhook 告警节流 | **方案 1：签名首次即推 + 10 分钟冷却抑制计数 + 全局防爆护栏** | 同 `signature` 首次触发立即异步推送精简 Discord Embed（**不发完整玩家 IP**，仅发环境前缀、客户端版本、`kind`、`errorCode`、脱敏 `route`、`reportedUserId`、截断 `message` + 首段 `stack`）；10 分钟冷却窗口内静默抑制并累加计数；冷却期满后再次触发时在下一条 Embed 中附带抑制期累计次数（如 `+17 suppressed in last 10m`）。配 `BoundedChannel(64, DropWrite)` + 全局 `5 条/分钟` 令牌桶 + `5s` 超时 + 停机 `1s` drain。 |
| 6 | 客户端发送可靠性与旧符号收口 | **方案 1：fire-and-forget + 干净更名 `enableClientErrorReporting` 并清理 `MaxErrorLength`** | 优先 `navigator.sendBeacon`（`text/plain;charset=UTF-8` `Blob`），不可用或返回 `false` 时降级 `fetch(..., { method: "POST", mode: "cors", credentials: "omit", keepalive: true })`，全链路吞错防递归 `unhandledrejection`，**不做离线持久化重试**。`reportErrorsToAdmin` 干净更名为 `enableClientErrorReporting`（默认 `true`，`isDevelopClient()` 下默认不上报）并新增 `allowErrorReportingInDevelop?: boolean`（默认 `false`）；删除 `Chat_Constants.Common.MaxErrorLength`；`window.onerror` / `unhandledrejection` 保留 `UiBridges_AppUiBridge.showError(text)`，其余错误源仅静默上报不重复弹窗。 |

### 1.3 显式非目标（Non-Goals）

以下事项均不属于 `0D-5b3`，**施工时严禁顺手改动**：
- 不修改 `CommonProto.proto`、`TinyWarsExternals` 或任何生成产物（`src/proto/schema/`、`MessageCodes.ts`、`ServerErrorCode.*`、`ClientErrorCode.*`、`AllSkins.json`、`default.res.json`、`CommonText.json`）。
- 不修改 MySQL 表结构，不新增 `StoreFor*`、Orleans Grain 或后台查表 GM 接口。
- 不修改 `src/Main.ts`（极早期 chunk 加载失败兜底留待 `0E-4` React-First 壳改造收口）。
- 不改动 `DomainReadModelRegistry` 注册清单（严格保持 **`84` 项**）；不增删任何客户端 Push 监听器（严格保持 **`23` 文件 / `97` 唯一 Push**）。
- 不将真实 Discord Webhook URL 或任何密钥提交进 git 追踪的 `appsettings.json`（仅留空串默认值，线上通过环境变量注入）。
- 不涉及 **0D-5c**（错误码瘦身、`CommonText` 按语种拆包与 `ErrorText` 三语回退）；不改动任何 `.exml` 皮肤；不安装 React / Tailwind / 任何新 npm 或 NuGet 包；不修改任何仓库根 `README.md`；未经明确指令不执行 `git stage` / `git commit`。

---

## 2. 双仓现状全量审计表、既有守卫预警与目标架构图

### 2.1 双仓受影响文件精确审计表

| 仓库 | 文件路径 | 改动性质 | 现存状况与精确行号 | 0D-5b3 处置方案 |
|------|----------|----------|--------------------|-----------------|
| `TinyWarsGameServerCs` | [ServerConfiguration.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs#L4-L18) | 修改 | 仅有 `IsDevelop` / `ConfigPrefix` / `Database*` / `ServerUrl` / `ClientUrl` / `Ssl*` / `Orleans*` | 新增可选 `ClientErrorWebhookUrl`（`string = string.Empty`）与 `ClientErrorAllowedOrigins`（`string[] = []`） |
| `TinyWarsGameServerCs` | `Twgs.MainServer/src/Telemetry/ClientErrorReportOptions.cs` | 新建 | 不存在 | 集中定义端点路径、8 KB 上限、IP/全局限流参数、Discord 冷却/队列/超时与停机 drain 预算 |
| `TinyWarsGameServerCs` | `Twgs.MainServer/src/Telemetry/ClientErrorReportPayload.cs` | 新建 | 不存在 | 定义入站 JSON DTO、Discord Embed/告警项及 NLog JSONL 落盘 Record（含 `reportedUserId` 未验签语义） |
| `TinyWarsGameServerCs` | `Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs` | 新建 | 不存在 | 实现 `IHostedService` + HTTP 请求处理、`Origin` 白名单校验、IP/全局令牌桶、流式 8 KB 读取、Schema 校验清洗、NLog 写入与 Discord 冷却异步队列 |
| `TinyWarsGameServerCs` | [NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs#L7-L33) | 修改 | 非 `"/"` 一律返回 `404` | 保留全局 `503` 门控后分流 `context.Request.Path == "/api/client-error"` 至 `ClientErrorReportService.handleHttpRequestAsync(context)`，其余非 `"/"` 路径（含 `/healthz`）仍返 `404` |
| `TinyWarsGameServerCs` | [NetClientConnection.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetClientConnection.cs#L71-L98) | **只读复用（零改动）** | 已提供 `resolveClientIp(HttpContext, bool)` 识别 `CF-Connecting-IP` 与 IPv4-mapped IPv6 | `ClientErrorReportService` 直接调用该函数提取真实 IP |
| `TinyWarsGameServerCs` | [Program.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Program.cs#L67-L84) | 修改 | 仅注册 `NetService` 与 3 个清理/校验 HostedService | 在 `builder.Host.ConfigureServices` 注册 `ClientErrorReportOptions` 与 `ClientErrorReportService`（单例 + HostedService，位于 `NetService` 之后、`GenericWebHostService` 之前），并在 `mapWebSocketEndpoint` 传入 |
| `TinyWarsGameServerCs` | [nlog.config](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/nlog.config#L1-L37) | 修改 | 仅有 `allfile` 与 `lifetimeConsole` 两个 target | 新增 `AsyncWrapper` 包裹的 `clientErrorFile`（JSONL、10 MB 滚动、14 天/30 文件上限），并在 `<rules>` 顶部加 `Twgs.ClientError` `final="true"` |
| `TinyWarsGameServerCs` | [KestrelTestServer.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs#L62-L106) | 修改 | 构造固定 `ServerConfiguration`，仅挂 WS 端点 | 扩展可选参数注入 `clientUrl`、`clientErrorAllowedOrigins`、`clientErrorReportOptions`、`clientErrorWebhookUrl`、`clientErrorLogSink`、`discordHttpHandler`、`timeProvider`，既有测试零改动兼容 |
| `TinyWarsGameServerCs` | `Twgs.MainServer.Tests/ClientErrorReportTests.cs` | 新建 | 不存在 | 覆盖路由/方法/503、Origin 白名单、`CF-Connecting-IP` 限流、`413`/`415`/`400`、JSONL 落盘字段、Discord 冷却/抑制计数/队列满不阻塞/停机不超时 |
| `TinyWarsClientInVite` | [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L30-L33) | 修改 | `getFullUrl()` 为私有函数 | 新增导出 `export function getServerUrl(): string { return getFullUrl(); }`（单一真源） |
| `TinyWarsClientInVite` | `src/appSessions/ClientErrorReporter.ts` | 新建 | 不存在 | 纯 Core 报错模块：端点推导、签名规范化、60s 冷却/LRU 64、30 条会话上限、7.5 KB 预算截断、`sendBeacon`/`fetch keepalive` 吞错发送、5 类报告入口与测试注入 |
| `TinyWarsClientInVite` | [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L372-L373) | 修改 | L372 `AppSessions_WarSessionController`，L373 `AppSessions_AppCore` | 在 L372 与 L373 之间插入 `export * as AppSessions_ClientErrorReporter from "./appSessions/ClientErrorReporter.ts";` |
| `TinyWarsClientInVite` | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L118), [L161-L177](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L161-L177), [L358-L359](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L358-L359), [L632-L707](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L632-L707) | 修改 | 内联 `_recentErrorReportTimes` 与 `Chat_Gateway.reqChatAddMessage(..., AdminUserId)` | 更名 `enableClientErrorReporting` + 新增 `allowErrorReportingInDevelop`；移除 `Chat_Constants`/`Users_Constants` import 及私聊上报；接线 `ClientErrorReporter`、`initLangText` 失败与 `CanvasSurfaceBridge` `"unrecoverable"` 跃迁监听 |
| `TinyWarsClientInVite` | [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L148-L166), [L225-L244](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L225-L244) | 修改 | `loadLegacyMainResourcesWithRetry` / `_waitForLegacyUiReadyWithRetry` / `_handleLangTextError` 仅打 `console`/`Logger` | 在 `ensureLegacyUiReady()` 与 `ensureLegacyMainResourcesReady()` 失败分支补充 `AppSessions_ClientErrorReporter.reportBootstrapError(...)`（`_handleLangTextError` 已由 `AppCore` 统一上报，避免重复上报） |
| `TinyWarsClientInVite` | [src/chat/Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Constants.ts#L6) | 修改 | `MaxErrorLength = 2000` 全库仅旧私聊报错引用 | 删除 `MaxErrorLength = 2000` |
| `TinyWarsClientInVite` | `tests/client-error-reporter.test.mjs` | 新建 | 不存在 | 覆盖端点推导、脱敏摘要、7.5 KB 截断、冷却/LRU/会话上限、开发态开关、WebGL 跃迁去重、`sendBeacon`/`fetch` 降级、异常不递归及 AST 防回退守卫 |
| `TinyWarsClientInVite` | [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L130-L146), [L2213-L2304](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L2213-L2304) | 修改 | 测试旧 `reportErrorsToAdmin` 与 `chatMessages` | 适配 `enableClientErrorReporting`、`allowErrorReportingInDevelop` 与 `AppSessions_ClientErrorReporter` |
| `TinyWarsClientInVite` | [tests/reconnect-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/reconnect-sync.test.mjs#L89-L91) | 修改 | stub 中带旧 `Chat_Constants.Common.MaxErrorLength` 与 `Users_Constants.Common.AdminUserId` | 清理或对齐不再需要的旧 stub 常量 |

> [!NOTE]
> `Twgs.MainServer/appsettings.json` **已被 git 追踪**，因此默认**不向其中写入任何真实 Discord Webhook URL**。`ServerConfiguration` 新增属性均带默认值（`""` 与 `[]`），存量 `appsettings.json` 不改也可正常反序列化；线上环境通过环境变量 `TWGS_CLIENT_ERROR_WEBHOOK_URL`（或 `TinyWarsGameServerConfigurationDict__<Version>__ClientErrorWebhookUrl`）注入密钥。

### 2.2 既有守卫预警（6 条红线）

1. **[tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs#L412-L435)**：硬断言 `src/Main.ts` 不得静态导入 `internal.ts` / `internalBoard.ts` / `internalLegacy.ts`，且必须动态导入 `./internalLegacy.ts`。本单不改动 `Main.ts`。
2. **[tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs#L64)**：`BOUNDARY_PREFIXES` 包含 `'src/appSessions/'`，新建 `src/appSessions/ClientErrorReporter.ts` 自动受守卫，严禁引用任何 `Egret_*`、`Stages_*`、`Ui_*`、`GamePanels_*`。
3. **`src/internal.ts` Barrel 导出顺序（防 TDZ）**：
   - `AppSessions_ClientErrorReporter` 登记在 `L372 AppSessions_WarSessionController` 与 `L373 AppSessions_AppCore` 之间。
   - **已核实依赖位置**：`Helpers_AppEnv` (`L6`)、`UiBridges_CanvasSurfaceBridge` (`L16`)、`AppSessions_NavigationStore` (`L23`)、`AppSessions_NetworkStore` (`L24`)、`AppSessions_AuthUserStore` (`L25`)、`AppSessions_LangStore` (`L251`)、`GameVersions_Utils` (`L358`) 均在 `L373` 之前；而 **`Networks_Manager` 在 `L448`、`Users_Model` 在 `L571`**。
   - 因此 `ClientErrorReporter.ts` 模块顶层**严禁**访问 `Networks_Manager` 或 `Users_Model`；读取 `reportedUserId` 优先使用 `AppSessions_AuthUserStore.getSnapshot().auth.userId`，`serverUrl` 由 `AppCore.bootstrap()` 注入或仅在运行时函数体内惰性调用 `Networks_Manager.getServerUrl()`。
4. **[tests/domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs)**：硬断言 `DomainReadModelRegistry` 精确为 **`84` 项**。`AppSessions_ClientErrorReporter` **严禁**调用 `DomainReadModelRegistry.register()`。
5. **[tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs)**：硬断言客户端 Push 监听器严格为 **`23` 文件 / `97` 唯一 Push**。本单零改动 Push 监听器。
6. **[Twgs.MainServer.Tests/NetEndpointAndStartupTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/NetEndpointAndStartupTests.cs#L43-L68)**：硬断言 `/other` 与 `/healthz` 返回 `404`、`/` 普通 HTTP 返回 `400`、响应不含 `Server` 头、未就绪前 `/` 返回 `503`。改造 `NetEndpointExtensions.cs` 时必须完整保持上述状态码契约不变。

### 2.3 目标架构图与上报/告警时序图

```mermaid
flowchart TD
    subgraph Client["TinyWarsClientInVite (Core / Legacy / 未来 React)"]
        W1["window.onerror"]
        W2["unhandledrejection"]
        W3["CanvasSurfaceBridge<br/>webglContextState == unrecoverable"]
        W4["bootstrap 资源失败<br/>(CommonText / LegacyUi / LegacyMain)"]
        W5["未来 React ErrorBoundary<br/>reportReactError()"]
        CER["AppSessions_ClientErrorReporter<br/>(Core, L372→L373)<br/>脱敏 + 签名冷却60s/LRU64 + 会话上限30 + 7.5KB预算"]
        UIERR["UiBridges_AppUiBridge.showError()<br/>(仅 window.onerror / unhandledrejection)"]
        W1 --> UIERR
        W2 --> UIERR
        W1 --> CER
        W2 --> CER
        W3 --> CER
        W4 --> CER
        W5 --> CER
    end

    subgraph Edge["拓扑 1A: Cloudflare 橙色云 (443)"]
        CF["ws_*.tinywars.online<br/>注入 CF-Connecting-IP"]
    end

    subgraph Server["TinyWarsGameServerCs (Kestrel 4001~4005)"]
        NE["NetEndpointExtensions<br/>503 门控 + 路径分流"]
        WS["/ (WebSocket tw-rpc-v1)<br/>NetService"]
        CEH["POST / OPTIONS /api/client-error<br/>ClientErrorReportService"]
        CHK["Origin 白名单 → Content-Type<br/>→ IP/全局令牌桶 → 8KB 流式读取<br/>→ JSON Schema 校验与截断"]
        NLOG["NLog AsyncWrapper<br/>Twgs.ClientError (final=true)<br/>./Logs/client-errors-YYYY-MM-DD.jsonl"]
        DCQ["BoundedChannel(64, DropWrite)<br/>签名 10m 冷却 + suppressedCount<br/>全局 5/min 限流 + 5s 超时"]
        HOOK["可选 Discord Webhook<br/>(无真实玩家完整 IP)"]
        NE --> WS
        NE --> CEH
        CEH --> CHK
        CHK --> NLOG
        CHK --> DCQ
        DCQ --> HOOK
    end

    CER -- "sendBeacon (text/plain Blob)<br/>降级 fetch keepalive" --> CF
    CF --> NE
```

```mermaid
sequenceDiagram
    participant App as "Client (AppCore / LegacyUiShell / React)"
    participant Rep as "ClientErrorReporter"
    participant Kestrel as "Kestrel /api/client-error"
    participant Log as "NLog JSONL (Async)"
    participant Ch as "Discord Channel & Worker"
    participant DC as "Discord Webhook"

    App->>Rep: report*(error, context)
    Rep->>Rep: 开关/开发态/端点校验<br/>规范化签名 & 60s 冷却 & 30 条上限<br/>字段截断 (UTF-8 <= 7.5 KB)
    Rep-->>Kestrel: sendBeacon / fetch(keepalive)<br/>POST text/plain;charset=UTF-8 (fire-and-forget)
    Kestrel->>Kestrel: 503 门控 → Origin 白名单 → Content-Type<br/>→ resolveClientIp → IP/全局令牌桶<br/>→ 流式 <= 8192B → Schema 校验清洗
    Kestrel->>Log: logger.Info(jsonLine) (异步入队)
    Kestrel->>Ch: TryWrite(alertCandidate) (非阻塞)
    Kestrel-->>Rep: 204 No Content (+ CORS 头)
    alt 新签名或距上次推送 >= 10 分钟
        Ch->>Ch: 读取并清零 suppressedCount，检查全局 5/min 桶
        Ch->>DC: POST Embed (<= 5s 超时，不含完整玩家 IP)
    else 冷却窗口内同签名
        Ch->>Ch: suppressedCount++ (静默抑制)
    end
```

---

## 3. HTTP 端点契约、JSON Schema 与安全/防滥用规范

### 3.1 路径、方法与 HTTP 状态码契约

端点路径：`POST /api/client-error` 与 `OPTIONS /api/client-error`（精确匹配 `context.Request.Path == "/api/client-error"`，区分大小写；不带尾斜杠）。

| 场景 / 检查顺序 | HTTP 状态码 | 响应头 / 说明 |
|-----------------|-------------|---------------|
| 1. `!netService.isAcceptingConnections` | `503 Service Unavailable` | 复用现有全局启动门控与停机拒收语义 |
| 2. Method 为 `OPTIONS`（CORS 预检） | 白名单命中 `204 No Content`；否则 `403 Forbidden` | 命中时返回 `Access-Control-Allow-Origin: <origin>`、`Access-Control-Allow-Methods: POST, OPTIONS`、`Access-Control-Allow-Headers: Content-Type`、`Access-Control-Max-Age: 600`、`Vary: Origin` |
| 3. Method 非 `POST` / `OPTIONS` | `405 Method Not Allowed` | 返回 `Allow: POST, OPTIONS` |
| 4. `Origin` 校验失败（生产缺头或不匹配；开发非 loopback/非扩展） | `403 Forbidden` | 始终不回写 `Access-Control-Allow-Origin`；返回 `Vary: Origin` |
| 5. `Content-Type` 不合法 | `415 Unsupported Media Type` | 仅允许 `text/plain` 或 `application/json`（忽略 `; charset=...` 参数与大小写），空 `Content-Type` 返回 `415` |
| 6. 真实 IP 令牌桶或全局令牌桶超限 | `429 Too Many Requests` | 附带 `Retry-After: 5` 与 CORS 头 |
| 7. 请求体超过 `8,192` 字节 | `413 Payload Too Large` | 先快拒 `Content-Length > 8192`，再**流式分块计数读取**（防伪造/分块传输绕过） |
| 8. 非法 UTF-8 / 非法 JSON / 根非对象 / 必填字段缺失或类型非法 | `400 Bad Request` | 附带 CORS 头，不写 NLog JSONL、不推 Discord |
| 9. 校验通过，已提交 NLog 异步队列（并尝试入 Discord 通道） | `204 No Content` | 附带 `Access-Control-Allow-Origin: <origin>`（当请求含 `Origin` 且通过校验）与 `Vary: Origin` |
| 10. 路径为 `"/"` | 同现状（非 WS `400` / WS `101`） | 完全保持不变 |
| 11. 其余任意路径（含 `/healthz`、`/other`） | `404 Not Found` | 完全保持不变，且全局无 `Server` 头 |

### 3.2 `Origin` 白名单判定规则

在 `ClientErrorReportService` 启动时预计算规范化 `HashSet<string>`（协议小写 + Host 小写 + 非默认端口，去尾 `/`）：
- **来源 1**：`ServerConfiguration.ClientUrl`（如 `https://classic.tinywars.online`、`https://dor.tinywars.online` 等）。
- **来源 2**：`ServerConfiguration.ClientErrorAllowedOrigins` 中每个合法 `http`/`https` URL 的 Origin（自动忽略空白或无效项并在启动日志打印 `Warn`）。
- **开发态（`IsDevelop == true`）额外规则**：
  - 缺失 `Origin` 请求头：放行（不回写 `Access-Control-Allow-Origin`），便于 xUnit、`curl` 与健康排查；
  - `Origin` 为合法 `http`/`https` 且 `uri.IsLoopback`（`localhost`、`127.0.0.1`、`::1`）任意端口：放行并反射 `Access-Control-Allow-Origin: <exact origin>`。
- **生产态（`IsDevelop == false`）规则**：
  - 缺失 `Origin` 或 `Origin == "null"` 或不在预计算白名单集合中：**一律 `403 Forbidden`**；
  - 若未来 Android APK WebView 使用特定自定义 Origin（如 `https://appassets.androidplatform.net`）或备用域名，直接配置 `ClientErrorAllowedOrigins` 即可放行，无需改代码重发。
- **免预检设计**：客户端固定发送 `Content-Type: text/plain;charset=UTF-8` 且不带 `Authorization`/自定义头，使跨域 `POST` 始终满足浏览器 **CORS 简单请求**（零 `OPTIONS` 预检往返），同时 `credentials: "omit"` 避免携带无关 Cookie。

### 3.3 JSON Payload Schema v1（客户端构建 + 服务端校验截断）

| 字段 | 类型 | 必填 | 客户端上限 | 服务端校验与清洗规则 |
|------|------|------|------------|----------------------|
| `schemaVersion` | `number` | 是 | 固定 `1` | 必须严格等于整数 `1`，否则 `400` |
| `kind` | `string` | 是 | 枚举 | 仅允许 `"windowError"` / `"unhandledRejection"` / `"reactErrorBoundary"` / `"bootstrap"` / `"webglUnrecoverable"` / `"manual"`，否则 `400` |
| `message` | `string` | 是 | `1000` 字符 | 非空白字符串，服务端去除控制字符（保留 `\n`/`\t`）后截断至 `1000` 字符 |
| `name` | `string` | 否 | `80` 字符 | 截断至 `80` 字符，缺失默认 `""` |
| `stack` | `string` | 否 | `3000` 字符 | 截断至 `3000` 字符，缺失默认 `""` |
| `componentStack` | `string` | 否 | `2000` 字符 | 仅 React `ErrorBoundary` 填充，截断至 `2000` 字符 |
| `errorCode` | `number \| string \| null` | 否 | `64` 字符 | 数字须有限整数，字符串截断至 `64` 字符，其他归 `null` |
| `signature` | `string` | 否 | `160` 字符 | 仅用于参考；**服务端基于清洗后的 `kind + name + message + stack首有效帧` 重新计算 `serverSignature`**，防止客户端伪造同一/随机签名绕过 Discord 冷却 |
| `clientVersion` | `string` | 否 | `64` 字符 | 截断至 `64` 字符 |
| `gameVersion` | `string` | 否 | `32` 字符 | 截断至 `32` 字符 |
| `route` | `string` | 否 | `128` 字符 | **仅允许安全路由摘要**（如 `"Lobby"`、`"RoomInfo:Mcr"`、`"MultiPlayerWar"`、`"CreateSettings:Scr"`），严禁含 `draft` 对象、密码、token 或 URL query |
| `networkStatus` | `string` | 否 | `32` 字符 | 截断至 `32` 字符 |
| `webglState` | `string` | 否 | `32` 字符 | 截断至 `32` 字符 |
| `reportedUserId` | `number \| null` | 否 | 正整数 | 仅接受 `> 0` 的整数，否则归 `null`；**在 JSONL 与 Discord 中均明确语义为未验签自报 ID，严禁用于鉴权或风控封禁** |
| `language` | `string` | 否 | `16` 字符 | 截断至 `16` 字符（如 `"zh"` / `"en"` / `"es"`） |
| `isApk` | `boolean` | 否 | 布尔 | 缺失默认 `false` |
| `userAgent` | `string` | 否 | `300` 字符 | 截断至 `300` 字符 |
| `timestampMs` | `number` | 否 | 毫秒时间戳 | 仅接受有限正数，缺失或明显异常时仅作参考，排序与归档以服务端 `receivedAtUtc` 为准 |

> [!IMPORTANT]
> 服务端反序列化须使用 `JsonDocument` 或显式 `System.Text.Json` `PropertyNameCaseInsensitive = false` + `JsonDocumentOptions { MaxDepth = 4 }`，忽略未知顶层字段（保持向后兼容），绝不把任意未校验对象原样写入 JSONL 或 Embed。

### 3.4 真实 IP 与多层限流参数

| 维度 | 参数名 | 默认值 | 说明 |
|------|--------|--------|------|
| 请求体大小 | `MaxBodyBytes` | `8,192` B | 服务端硬上限；客户端总字节预算 `<= 7,500` B 留出安全余量 |
| 单 IP 令牌桶 | `PerIpCapacity` / `PerIpRefillPerSecond` | `10` / `0.2`（12/min） | 真实 IP 复用 `NetClientConnection.resolveClientIp(context, isDevelop)`（生产读 `CF-Connecting-IP`） |
| IP 追踪上限 | `MaxTrackedIps` | `4,096` | 达到上限时优先淘汰最久未活跃条目，防止伪造 IP 洪水导致内存无限增长 |
| 全局令牌桶 | `GlobalCapacity` / `GlobalRefillPerSecond` | `60` / `2.0`（120/min） | 兜底保护磁盘 I/O 与 JSON 解析 CPU |
| Discord 单签名冷却 | `DiscordCooldown` | `10 分钟` | 同 `serverSignature` 窗口内抑制推送并累计 `suppressedCount` |
| Discord 签名表上限 | `DiscordMaxTrackedSignatures` | `512` | 达到上限时淘汰最旧条目 |
| Discord 全局令牌桶 | `DiscordGlobalCapacity` / `DiscordGlobalRefillPerSecond` | `5` / `5.0 / 60.0`（5/min） | 防大面积发版故障触发 Discord Webhook `429` |
| Discord 队列 | `DiscordQueueCapacity` | `64` | `BoundedChannelFullMode.DropWrite`，队列满直接丢弃并计入 `Warn` 指标，绝不阻塞 HTTP 请求 |
| Discord HTTP 超时 | `DiscordHttpTimeout` | `5 秒` | 单次 POST 超时即放弃 |
| 停机 Drain 上限 | `ShutdownDrainTimeout` | `1 秒` | 适配 `HostOptions.ShutdownTimeout = 8s` 与 `PM2_KILL_TIMEOUT = 10s` |

---

## 4. 服务端设计（`TinyWarsGameServerCs`）

### 4.1 [ServerConfiguration.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs)

新增两个可选属性（保持存量 `appsettings.json` 零改动可反序列化）：
```csharp
public string   ClientErrorWebhookUrl     { get; init; } = string.Empty;
public string[] ClientErrorAllowedOrigins { get; init; } = [];
```
Webhook URL 解析优先级：
1. 环境变量 `TWGS_CLIENT_ERROR_WEBHOOK_URL`（若非空白）；
2. `serverConfiguration.ClientErrorWebhookUrl`（ASP.NET Core 原生亦支持 `TinyWarsGameServerConfigurationDict__<Version>__ClientErrorWebhookUrl`）；
3. 若最终为空串或非 `https://`（生产环境；测试注入自定义 `HttpMessageHandler` 时豁免）→ 视为禁用 Discord 告警，启动日志打印一条 `Info` 提示，不抛异常。

### 4.2 `Twgs.MainServer/src/Telemetry/ClientErrorReportOptions.cs` 与 `ClientErrorReportPayload.cs`

- `ClientErrorReportOptions`：`sealed class`，全部默认值见第 3.4 节表，构造/测试时可按需覆写以便快速单测冷却与限流。
- `ClientErrorReportPayload`：
  - `ClientErrorLogRecord`（写入 NLog JSONL 的单行对象，camelCase）：
    - `receivedAtUtc`（ISO-8601 UTC 字符串）
    - `serverVersion`
    - `serverSignature`（SHA-256 前 16 位 hex，基于 `kind|name|normalizedMessage|firstStackLine`）
    - `clientIp`（留存于服务器本地 JSONL 供排查网络/地域问题，**不发送到 Discord**）
    - `origin`
    - 清洗后的客户端字段：`schemaVersion`、`kind`、`name`、`message`、`stack`、`componentStack`、`errorCode`、`clientSignature`、`clientVersion`、`gameVersion`、`route`、`networkStatus`、`webglState`、`reportedUserId`（注释明确未验签）、`language`、`isApk`、`userAgent`、`clientTimestampMs`
  - `DiscordAlertItem`：`sealed record`（含 `ServerSignature`、`Kind`、`Name`、`Message`、`FirstStackLine`、`ErrorCode`、`ClientVersion`、`GameVersion`、`Route`、`NetworkStatus`、`WebGlState`、`ReportedUserId`、`IsApk`、`ReceivedAtUtc`、`SuppressedCount`）。

### 4.3 `Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs`

核心职责拆分（全内存无锁热路径或短 `Lock`，参考 .NET 10 `System.Threading.Lock`）：
1. **构造函数**：
   - 接收 `ILogger<ClientErrorReportService>`、`IServerConfigurationManager`、`ClientErrorReportOptions?`、可选注入 `Action<string>? logWriterOverride`、`HttpMessageHandler? httpMessageHandlerOverride`、`TimeProvider? timeProvider`、`string? webhookUrlOverride`（所有可选注入仅供 `Twgs.MainServer.Tests` 使用，或按 `internal` 构造函数 + 公共 DI 构造函数暴露）。
   - 使用 `LogManager.GetLogger("Twgs.ClientError")` 输出单行 JSON。
2. **生命周期（`IHostedService`）**：
   - `StartAsync`：若 Discord 告警已启用（非空 URL，且 `!IsDevelop` 或显式注入测试 `httpMessageHandlerOverride`），启动单后台消费者 `Task _alertWorkerTask` 读取 `Channel<DiscordAlertItem>`；
   - `StopAsync`：标记 `Channel.Writer.TryComplete()`，以 `ShutdownDrainTimeout = 1s` 等待 `_alertWorkerTask` 收尾，超时即取消内部 `CancellationTokenSource` 并记录 `Debug`/`Warn`，绝不阻塞宿主机停机。
3. **`handleHttpRequestAsync(HttpContext context)`**：
   - 严格按第 3.1 节顺序执行：`OPTIONS` 预检 → 方法检查 (`405`) → `Origin` 白名单 (`403`) → `Content-Type` (`415`) → IP 令牌桶 & 全局令牌桶 (`429`) → 流式 8,192 字节上限读取 (`413`) → `JsonDocument` 解析与字段清洗 (`400`) → 生成 `serverSignature` 与 `ClientErrorLogRecord` → 单行 `JsonSerializer.Serialize` 写入 `Twgs.ClientError` → 调用 `tryEnqueueDiscordAlert(...)` → 返回 `204 No Content`。
   - **流式上限读取实现要点**：不要先 `ReadToEndAsync()` 再判断长度；应使用 `ArrayPool<byte>.Shared` 租赁 `maxBodyBytes + 1`（8,193 B）缓冲循环 `ReadAsync`，累计超过 `8,192` 字节立即中止读取并返回 `413`。
4. **Discord 冷却与抑制计数算法（精确语义）**：
   - 维护 `_signatureStates: Dictionary<string, SignatureAlertState>`（`LastSentAtUtc`、`SuppressedCount`、`LastSeenAtUtc`），配合简单 LRU 或上限淘汰（超过 `DiscordMaxTrackedSignatures = 512` 时淘汰 `LastSeenAtUtc` 最早的条目）。
   - 收到新错误时（在 `_alertLock` 内原子执行）：
     - 若不存在该 `serverSignature` 或 `now - state.LastSentAtUtc >= options.DiscordCooldown`：
       - **检查全局 Discord 令牌桶（5 条/分钟）**：
         - 有令牌 → 取出 `suppressed = state?.SuppressedCount ?? 0`，更新 `state.LastSentAtUtc = now`、`state.SuppressedCount = 0`、`state.LastSeenAtUtc = now`，构造 `DiscordAlertItem(..., SuppressedCount: suppressed)`，非阻塞 `TryWrite` 进 `BoundedChannel(64, DropWrite)`；若 `TryWrite` 返回 `false`（队列满），**把 `suppressed` 加回 `state.SuppressedCount`（或记一条丢弃日志）**，防止丢告警且误以为已发出；
         - 无令牌 → `state.SuppressedCount++`（延后至下次有令牌且冷却满足时携带累计抑制数）。
     - 若处于 10 分钟冷却窗口内 → `state.SuppressedCount++`，更新 `state.LastSeenAtUtc = now`，直接返回。
   - **Discord Embed 内容（严禁携带完整玩家 IP）**：
     - `title`：`[{serverVersion}] Client Error ({kind})`（附带 ` +{suppressedCount} suppressed in last 10m` 当 `suppressedCount > 0`）
     - `color`：`15158332`（红，`webglUnrecoverable`/`reactErrorBoundary`）或 `15105570`（橙，其余）
     - `description`：截断的 `name: message`（<= 300 字符）+ 代码块首 4 行堆栈（<= 450 字符）
     - `fields`：`Signature`、`Client / Game`、`Route`、`Net / WebGL`、`ErrorCode`、`ReportedUserId`（标明 `unverified`）、`APK`
     - `allowed_mentions`：`{ "parse": [] }`（禁用 `@everyone` / `@here` / 用户提及注入）
     - 对 `message`/`stack`/`route` 中的 ```` ``` ```` 做零宽/反引号转义，防止破坏 Discord Markdown 代码块。

### 4.4 [NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs)

修改签名（为兼容现有调用点，提供默认参数或保留重载）：
```csharp
public static WebApplication mapWebSocketEndpoint(
    this WebApplication       app,
    NetService                netService,
    ClientErrorReportService? clientErrorReportService = null
)
```
在 `app.Run(async context => { ... })` 中：
1. 若 `!netService.isAcceptingConnections` → 返回 `503`；
2. 若 `(clientErrorReportService is not null) && (context.Request.Path == ClientErrorReportOptions.EndpointPath)` → `await clientErrorReportService.handleHttpRequestAsync(context); return;`；
3. 若 `context.Request.Path != "/"` → 返回 `404`；
4. 若 `!context.WebSockets.IsWebSocketRequest` → 返回 `400`；
5. `await netService.handleWebSocketRequestAsync(context);`。

> [!NOTE]
> 在 `Program.cs` 中注册 `ClientErrorReportService` 并显式传入 `mapWebSocketEndpoint(netService, clientErrorReportService)`；当某些旧测试不关心报错端点时，不传该参数则 `/api/client-error` 维持 `404`，零破坏现有测试契约。

### 4.5 [Program.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Program.cs)

调整后的 `IHostedService` 注册顺序：
1. `ServerConfigurationManager`
2. `SiloHostedService` (`UseOrleans`)
3. `NetService` (`StoppingAsync` 优先排空 WS 连接)
4. `ClientErrorReportService`（`AddSingleton<ClientErrorReportOptions>`、`AddSingleton<ClientErrorReportService>`、`AddHostedService(sp => sp.GetRequiredService<ClientErrorReportService>())`）
5. `WarValidatorHostedService`
6. `ChatCleanupHostedService`
7. `UserSessionCleanupHostedService`
8. `GenericWebHostService`（由 `WebApplicationBuilder.Build()` 追加）

### 4.6 [nlog.config](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/nlog.config)

在 `<targets>` 中新增异步滚动 JSONL target：
```xml
<target xsi:type="AsyncWrapper"
        name="clientErrorFileAsync"
        queueLimit="1024"
        overflowAction="Discard"
        timeToSleepBetweenBatches="100">
  <target xsi:type="File"
          name="clientErrorFile"
          fileName="./Logs/client-errors-${shortdate}.jsonl"
          archiveFileName="./Logs/archives/client-errors-${shortdate}.{#}.jsonl"
          archiveAboveSize="10485760"
          archiveNumbering="Sequence"
          maxArchiveDays="14"
          maxArchiveFiles="30"
          encoding="utf-8"
          concurrentWrites="false"
          keepFileOpen="true"
          layout="${message}" />
</target>
```
在 `<rules>` **最顶部**（`<logger name="*" ...>` 之前）新增：
```xml
<logger name="Twgs.ClientError" minlevel="Info" writeTo="clientErrorFileAsync" final="true" />
```
要点：
- `overflowAction="Discard"` + `queueLimit="1024"` 确保极端磁盘慢写或洪峰下不反压 Kestrel 工作线程也不 OOM；
- `final="true"` 阻止客户端报错日志流入 `allfile` 或 `lifetimeConsole`；
- `layout="${message}"` 配合单行 JSON 序列化保证每行严格是一条可被 `jq` 直接消费的 JSON 对象。

---

## 5. 客户端设计（`TinyWarsClientInVite`）

### 5.1 [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L30-L33)

新增导出复用现有 `getFullUrl()`：
```ts
export function getServerUrl(): string {
    return getFullUrl();
}
```
确保本地或测试覆盖 WS 地址时，错误上报目标自动保持单一真源。

### 5.2 新建 `src/appSessions/ClientErrorReporter.ts`（`AppSessions_ClientErrorReporter`）

登记于 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L372-L373)（`AppSessions_WarSessionController` 之后、`AppSessions_AppCore` 之前）。

#### 公开类型与 API
```ts
export type ClientErrorKind =
    | "windowError"
    | "unhandledRejection"
    | "reactErrorBoundary"
    | "bootstrap"
    | "webglUnrecoverable"
    | "manual";

export interface ClientErrorReporterConfig {
    readonly enabled?        : boolean;
    readonly allowInDevelop? : boolean;
    readonly getServerUrl?   : () => string | null | undefined;
}

export interface ClientErrorReportExtra {
    readonly errorCode?  : number | string | null;
    readonly routeHint?  : string;
    readonly rawMessage? : string;
}

export interface ClientErrorReportPayload {
    readonly schemaVersion  : 1;
    readonly kind           : ClientErrorKind;
    readonly name           : string;
    readonly message        : string;
    readonly stack          : string;
    readonly componentStack : string;
    readonly errorCode      : number | string | null;
    readonly signature      : string;
    readonly clientVersion  : string;
    readonly gameVersion    : string;
    readonly route          : string;
    readonly networkStatus  : string;
    readonly webglState     : string;
    readonly reportedUserId : number | null;
    readonly language       : string;
    readonly isApk          : boolean;
    readonly userAgent      : string;
    readonly timestampMs    : number;
}

export interface ClientErrorReporterRuntimeAdapter {
    readonly now?        : () => number;
    readonly sendBeacon? : (url: string, body: string) => boolean;
    readonly fetchPost?  : (url: string, body: string) => Promise<unknown>;
    readonly getUserAgent? : () => string;
    readonly getServerUrl? : () => string | null | undefined;
}
```
导出函数：
- `deriveEndpointUrl(serverUrl: string | null | undefined): string | null`
  - 仅接受 `ws://`、`wss://`、`http://`、`https://`；
  - 将 `wss:` → `https:`、`ws:` → `http:`，去掉 `pathname` 尾 `/`（忽略 query/hash）后拼接 `/api/client-error`；
  - 空串（如 `Awbw`）或非法 URL 返回 `null` 并安全跳过上报。
- `formatRouteSummary(route: AppSessions_NavigationTypes.MainRoute): string`
  - 仅输出安全摘要字符串（不含任何 `draftId`/对象数据）：如 `"Lobby"`、`"LobbyMenu:Mcr"`、`"RoomInfo:Mcr"`、`"CreateMapList:Scr"`、`"CreateSettings:Mfr"`、`"PreviewMapList:Atr"`、`"WatchWar:Ongoing"`、`"MultiPlayerWar"`、`"SinglePlayerWar"`、`"ReplayWar"`、`"HalfwayReplayWar"`、`"MapEditorWar"` 等。
- `configure(config: ClientErrorReporterConfig): void`
- `reportWindowError(args: { message: string; err?: unknown }): boolean`
- `reportUnhandledRejection(reason: unknown): boolean`
- `reportReactError(error: unknown, componentStack?: string, extra?: ClientErrorReportExtra): boolean`
- `reportBootstrapError(stage: string, error: unknown, extra?: ClientErrorReportExtra): boolean`
- `reportWebGlUnrecoverable(extra?: ClientErrorReportExtra): boolean`
- `reportManualError(error: unknown, extra?: ClientErrorReportExtra): boolean`
- `setRuntimeAdapterForTest(adapter: Partial<ClientErrorReporterRuntimeAdapter> | null): void`
- `resetForTest(): void`

#### 核心状态与防护不变量
- 常量：`COOLDOWN_MS = 60_000`、`SIGNATURE_CACHE_LIMIT = 64`、`SESSION_REPORT_LIMIT = 30`、`MAX_PAYLOAD_UTF8_BYTES = 7_500`、`MAX_SIGNATURE_LEN = 160`、`MAX_MESSAGE_LEN = 1_000`、`MAX_STACK_LEN = 3_000`、`MAX_COMPONENT_STACK_LEN = 2_000`、`MAX_USER_AGENT_LEN = 300`。
- 守卫顺序：
  1. `!_enabled` → 返回 `false`；
  2. `Helpers_AppEnv.isDevelopClient() && !_allowInDevelop` → 返回 `false`；
  3. `_sentCount >= SESSION_REPORT_LIMIT` → 返回 `false`（单会话封顶 30 条，防死循环）；
  4. 解析 `endpointUrl = deriveEndpointUrl(...)` 为 `null` → 返回 `false`；
  5. 签名规范化：剥离 `:line:col`、URL `?query` / `#hash` 与长十六进制地址，取前 `160` 字符；LRU `64` + `60s` 冷却命中 → 返回 `false`；
  6. 构建 Payload 后计算 UTF-8 字节长度（优先 `TextEncoder`，环境无 `TextEncoder` 时按 worst-case 估算），若超过 `7,500` B，依次缩短 `stack` → `componentStack` → `message` 直至满足 `<= 7,500` B；
  7. 发送前更新 LRU 缓存与 `++_sentCount`，调用发送逻辑：
     - **优先** `sendBeacon(url, new Blob([json], { type: "text/plain;charset=UTF-8" }))`；
     - 若 `sendBeacon` 缺失、抛错或返回 `false`，降级调用 `fetch(url, { method: "POST", mode: "cors", credentials: "omit", keepalive: true, headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: json })`；
     - 全程包裹 `try/catch`，`fetch` Promise 必挂 `.catch(() => {})`，**绝不抛出异常或引发递归 `unhandledrejection`**；
     - **不做 `localStorage` / `sessionStorage` / IndexedDB 离线持久化重试**。
- 上下文读取（全在 Core 层且无 TDZ）：
  - `clientVersion`：`Helpers_AppEnv.getClientVersion()`
  - `gameVersion`：`Helpers_AppEnv.getGameVersion()`
  - `route`：`formatRouteSummary(AppSessions_NavigationStore.getCurrentRoute())`
  - `networkStatus`：`AppSessions_NetworkStore.getSnapshot().status`
  - `webglState`：`UiBridges_CanvasSurfaceBridge.getSnapshot().webglContextState`
  - `reportedUserId`：`AppSessions_AuthUserStore.getSnapshot().auth.userId`（仅当 `isLoggedIn` 且为正整数时填充，否则 `null`）
  - `language`：将 `AppSessions_LangStore.getSnapshot().languageType` 映射为 `"zh"` / `"en"` / `"es"`（或数字回退字符串）
  - `isApk`：`Helpers_AppEnv.getApkBridge() != null`

### 5.3 [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)

精确改动点：
1. `AppCoreBootstrapOptions`（L114-L124）：
   - 将 `reportErrorsToAdmin? : boolean;` 更名为 `enableClientErrorReporting? : boolean;`（默认 `true`）；
   - 新增 `allowErrorReportingInDevelop? : boolean;`（默认 `false`，供本地真机 E2E 验收开启）。
2. 移除顶部 `Chat_Constants`（L27）、`Users_Constants`（L82）import（`Chat_Gateway` 仍保留用于 `init()` 与 `resetForTest()`）。
3. 删除模块内 `_ERROR_REPORT_COOLDOWN_MS`、`_ERROR_REPORT_CACHE_LIMIT`、`_ERROR_SIGNATURE_MAX_LEN`、`_reportErrorsToAdmin`、`_recentErrorReportTimes`（L126-L128, L161-L162）。
4. 在 `bootstrap()` 中：
   - 调用：
     ```ts
     AppSessions_ClientErrorReporter.configure({
         enabled        : options.enableClientErrorReporting !== false,
         allowInDevelop : options.allowErrorReportingInDevelop === true,
         getServerUrl   : () => Networks_Manager.getServerUrl(),
     });
     ```
   - 在 `initLangText()` `catch (error)` 处（L181-L187）调用 `AppSessions_ClientErrorReporter.reportBootstrapError("langText", error)`（注意：`onLangTextError` 仍照常执行）；
   - 安装 `UiBridges_CanvasSurfaceBridge.subscribe(...)` 监听 `webglContextState` **从非 `"unrecoverable"` 跃迁至 `"unrecoverable"`**（记录 `_lastObservedWebGlState`），跃迁时调用 `AppSessions_ClientErrorReporter.reportWebGlUnrecoverable()`（不弹 `CommonErrorPanel`，由 `DomHost` 既有兜底条负责玩家提示）。
5. `_initListenerForWindowOnError()`（L632-L668）：
   - `window.onerror` 保留格式化文本调用 `console.warn` + `UiBridges_AppUiBridge.showError(text)`，上报改为 `AppSessions_ClientErrorReporter.reportWindowError({ message: String(message ?? "Unknown error."), err })`；
   - `unhandledrejection` 保留格式化文本调用 `console.warn` + `UiBridges_AppUiBridge.showError(text)`，上报改为 `AppSessions_ClientErrorReporter.reportUnhandledRejection(err.reason)`。
6. 删除原 `_showErrorText` 末尾的管理员私聊逻辑（L673-L706），`_showErrorText` 仅保留 `console.warn(text)` + `UiBridges_AppUiBridge.showError(text)`。
7. `resetForTest()`（L322-L394）：取消 `CanvasSurfaceBridge` 订阅、重置 `_lastObservedWebGlState = "ok"`、调用 `AppSessions_ClientErrorReporter.resetForTest()`。

### 5.4 [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)

- 在 `loadLegacyMainResourcesWithRetry()` 的 `catch (error)`（L154）增加：
  ```ts
  AppSessions_ClientErrorReporter.reportBootstrapError("legacyMainResources", error);
  ```
- 在 `_waitForLegacyUiReadyWithRetry()` 的 `while (!result.ok)`（L227）增加：
  ```ts
  AppSessions_ClientErrorReporter.reportBootstrapError("legacyUiResources", result.error);
  ```
- `_handleLangTextError()` 不重复调用（`AppCore.bootstrap` 已上报 `"langText"`）。
- `LegacyUiShell.ts` 经 `internalLegacy.ts`（其首行 `export * from "./internalBoard.ts"` 传递导出 `internal.ts`）引用 `AppSessions_ClientErrorReporter`，完全符合三层 Barrel 规则。

### 5.5 [src/chat/Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Constants.ts#L6)

- 删除已全库零引用的 `MaxErrorLength = 2000`（保留 `MaxMessageLength`、`TeamDivider`、`HistoryMessageCount`）。

---

## 6. 测试矩阵、静态防回退守卫与关键坑点预警

### 6.1 服务端新建测试：`Twgs.MainServer.Tests/ClientErrorReportTests.cs`

| 用例组 | 验收断言 |
|--------|----------|
| 路由、方法与启动门控 | 未就绪前 `POST`/`OPTIONS /api/client-error` 返 `503`；`GET`/`PUT /api/client-error` 返 `405` 且含 `Allow: POST, OPTIONS`；`/other`、`/healthz` 仍返 `404`；无 `Server` 头 |
| `Origin` / CORS 白名单 | 生产态（`IsDevelop: false`）：命中 `ClientUrl` 或 `ClientErrorAllowedOrigins` 返 `204` + 准确 `Access-Control-Allow-Origin` + `Vary: Origin`；缺失 `Origin`、`Origin: null`、未授权域名返 `403` 且无 `ACAO` 头；`OPTIONS` 预检命中返 `204`、未命中返 `403`。开发态（`IsDevelop: true`）：放行 `localhost:5173`、`127.0.0.1:4173` 与无 `Origin` |
| `Content-Type` 与 8 KB 硬上限 | `text/plain`、`text/plain;charset=UTF-8`、`application/json` 均通过；`application/octet-stream` 或缺失返 `415`；`Content-Length > 8192` 与 chunked 无 `Content-Length` 但实际 `8193` B 均返 `413` |
| Schema 校验与字段清洗 | 非法 JSON、`schemaVersion: 2`、未知 `kind`、空白 `message` 均返 `400` 且不写日志不推告警；超长 `message`/`stack`/`componentStack` 被正确截断；`reportedUserId: -5` 归 `null`；未知顶层字段被忽略且返 `204`；`serverSignature` 忽略客户端伪造 `signature` |
| `CF-Connecting-IP` 与多层限流 | 生产态不同 `CF-Connecting-IP` 各自独立限流，同 IP 超突发容量返 `429` + `Retry-After`；开发态忽略伪造 `CF-Connecting-IP`；全局桶耗尽返 `429`；超过 `MaxTrackedIps` 触发淘汰不崩溃 |
| Discord Webhook 冷却与防爆 | 使用 `FakeTimeProvider` + `StubHttpMessageHandler`：首次触发立即 POST（断言 `allowed_mentions.parse == []` 且不含完整 `clientIp`）；`+5m` 同签名重复 3 次均被抑制不发 POST；`+10m01s` 再次触发发 POST 且标题/描述含 `+3 suppressed`；全局 `5/min` 耗尽后不再 POST；队列满时 HTTP 仍速返 `204`；宿主机 `StopAsync` 在 `<= 1.5s` 内干净退出 |

### 6.2 客户端新建测试：`tests/client-error-reporter.test.mjs`

| 用例组 | 验收断言 |
|--------|----------|
| `deriveEndpointUrl` | `wss://ws_legacy.tinywars.online` → `https://ws_legacy.tinywars.online/api/client-error`；`ws://localhost:4000/` → `http://localhost:4000/api/client-error`；`http://127.0.0.1:4000` 正常推导；`""`（`Awbw`）与非法协议返回 `null` |
| 结构化 Payload 与脱敏 | 验证 `schemaVersion: 1`、`kind`、`route` 仅含安全摘要（不含 `draftId`/密码）、`reportedUserId` 正确读 `AuthUserStore`、`language`/`isApk`/`networkStatus`/`webglState` 准确填充 |
| 字节预算截断 | 注入超长中文/Emoji（多字节 UTF-8）`message` + `stack` + `componentStack`，断言最终序列化 UTF-8 字节 `<= 7500` 且仍为合法 JSON |
| 冷却 / LRU / 会话上限 | 同签名（仅 `:line:col` 不同）60s 内去重，超过 60s 复报；LRU 64 淘汰最早签名；单会话达到 30 条后停止发送；`resetForTest()` 清零全部状态 |
| 开关与开发态策略 | `enabled: false` 不发送；`DEVELOP` 下默认不发送；`DEVELOP` + `allowInDevelop: true` 正常发送；未登录 & WS `disconnected` 状态仍正常发送 |
| `sendBeacon` 与 `fetch` 降级 | `sendBeacon` 返回 `true` 时不调 `fetch`；`sendBeacon` 返回 `false` 或缺失/抛错时降级 `fetch`；`fetch` 拒绝时静默吞错不产生 unhandledrejection |
| 静态 AST 防回退守卫 | 全仓扫描 `src/`（排除 `proto/`）零处 `Chat_Gateway.reqChatAddMessage` 使用 `AdminUserId` 或报错路径；零处引用已删除的 `MaxErrorLength` 与 `reportErrorsToAdmin` |

### 6.3 受影响既有测试适配清单

1. [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L130-L146), [L2213-L2304](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L2213-L2304)：将旧的 admin-chat 用例改造为验证 `enableClientErrorReporting`、`allowErrorReportingInDevelop`、`AppSessions_ClientErrorReporter` 委托调用、WebGL `"unrecoverable"` 跃迁只上报一次且不弹 `CommonErrorPanel`、`initLangText` 失败触发 `reportBootstrapError("langText", ...)`，并强断言 `chatMessages.length === 0`。
2. [tests/reconnect-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/reconnect-sync.test.mjs#L89-L91)：移除 stub 中已废弃的 `Chat_Constants.Common.MaxErrorLength` 与 `Users_Constants.Common.AdminUserId`（若无其他断言依赖）。
3. 回归确认以下守卫全部绿色：`tests/internal-modules.test.mjs`、`tests/infra-egret-boundary.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（84 项）、`tests/ws-rpc-manager.test.mjs`（23 文件 / 97 Push）、`Twgs.MainServer.Tests/NetEndpointAndStartupTests.cs`。

### 6.4 关键坑点提前预警（7 条）

1. **`nlog.config` 规则顺序**：`Twgs.ClientError` 的 `final="true"` 规则必须置于 `<logger name="*" ...>` **上方**，否则客户端报错会双写进主日志和控制台并刷屏。
2. **绝不盲信 `Content-Length`**：攻击者可能使用 chunked transfer encoding 或伪造头绕过大小检查，必须边读边按字节计数并在 `8,193` B 立刻终止返回 `413`。
3. **Discord `allowed_mentions` 与反引号转义**：玩家可构造异常消息含 `@everyone` 或 ```` ``` ````，必须显式传 `allowed_mentions: { parse: [] }` 并转义三反引号。
4. **不要把完整玩家 IP 发往第三方 Discord**：IP 仅写入服务器本地 NLog JSONL（受服务器访问控制与 14 天轮转保护），Discord Embed 只发错误与会话摘要。
5. **TDZ 导出顺序陷阱**：`AppSessions_ClientErrorReporter` 置于 `src/internal.ts` `L372`–`L373`（早于 `L448 Networks_Manager` 与 `L571 Users_Model`），模块顶层严禁访问这两个命名空间。
6. **客户端 UTF-8 字节长度 vs JS `string.length`**：中文报错 1 字符 = 3 UTF-8 字节，若仅按 `.length` 截断可能突破服务端 `8,192` B 触发 `413` 丢包，必须按 UTF-8 字节预算裁剪。
7. **`sendBeacon` 与 `text/plain` 简单请求**：若将 `Blob` 类型误设为 `application/json`，跨域发送会触发 CORS `OPTIONS` 预检，而部分浏览器在 `pagehide`/卸载期会取消带预检的请求；客户端必须固定使用 `text/plain;charset=UTF-8`。

---

## 7. 分阶段实施清单与全量验收方案

### Phase 1：服务端独立上报端点、NLog JSONL 与 Discord 冷却告警（`TinyWarsGameServerCs`）
- [x] 在 `ServerConfiguration.cs` 新增 `ClientErrorWebhookUrl`、`ClientErrorAllowedOrigins`（默认值 `""` / `[]`）。
- [x] 新建 `Twgs.MainServer/src/Telemetry/ClientErrorReportOptions.cs`、`ClientErrorReportPayload.cs`、`ClientErrorReportService.cs`。
- [x] 更新 `Twgs.MainServer/src/Net/NetEndpointExtensions.cs`（接入 `/api/client-error` 分流，保留其余契约）与 `Twgs.MainServer/src/Program.cs`（注册单例 + HostedService 并传入 `mapWebSocketEndpoint`）。
- [x] 更新 `Twgs.MainServer/nlog.config`（新增 `clientErrorFileAsync` JSONL 滚动目标与顶部 `final="true"` 规则）。
- [x] 扩展 `KestrelTestServer.cs` 可选参数并新建 `Twgs.MainServer.Tests/ClientErrorReportTests.cs`。
- [x] 执行验证：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` 与 `dotnet test Twgs.MainServer.Tests --no-restore`。

### Phase 2：客户端 `AppSessions_ClientErrorReporter` 与旧私聊报错清理（`TinyWarsClientInVite`）
- [x] 在 `src/networks/Manager.ts` 导出 `getServerUrl()`。
- [x] 新建 `src/appSessions/ClientErrorReporter.ts` 并在 `src/internal.ts` L372–L373 注册。
- [x] 改造 `src/appSessions/AppCore.ts`（更名 `enableClientErrorReporting`、新增 `allowErrorReportingInDevelop`、移除 `Chat_Gateway` 私聊上报及无用 import、接入 `initLangText` 失败与 `CanvasSurfaceBridge` `"unrecoverable"` 跃迁监听）。
- [x] 更新 `src/uiBridges/LegacyUiShell.ts`（补充 `legacyUiResources` / `legacyMainResources` 失败上报）并删除 `src/chat/Constants.ts` 中 `MaxErrorLength`。
- [x] 新建 `tests/client-error-reporter.test.mjs`，适配 `tests/app-core-bootstrap.test.mjs` 与 `tests/reconnect-sync.test.mjs`。

### Phase 3：双仓全量回归与静态构建校验
- [x] 客户端：`npm run check`（0 错误）、`npm test`（全量通过）、`npm run build`（生成 `dist/`）、`npm run testEgretCircleRef`（通过）。
- [x] 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`（0 新警告/错误）与 `dotnet test Twgs.MainServer.Tests --no-restore`（全量通过）。
- [x] 确认 `git status` 仅包含预期变更，无多余临时文件、无真实 Webhook URL 写入 `appsettings.json`。

### Phase 4：本地真实 `Twgs.MainServer` + Vite + `chrome-devtools-local` 四场景 E2E 验收
- [x] **场景 1（正常跨域 `sendBeacon` / `fetch` 免预检上报）**：在本地启动 `Twgs.MainServer`（`DevelopmentA`, `http://localhost:4000`）与 Vite 开发服，临时开启 `allowErrorReportingInDevelop: true` 后在未登录页触发 `window.onerror` 与 `Promise.reject(...)` → 预期 Network 面板看到 `POST http://localhost:4000/api/client-error` 返 `204` 且无多余 `OPTIONS` 预检，玩家仍正常看到 `CommonErrorPanel`，`./Logs/client-errors-*.jsonl` 新增合法单行 JSON（含 `kind`、`route: "Login"`、`reportedUserId: null`），且主 `nlog-all-*.log` 无污染。
- [x] **场景 2（WebGL `unrecoverable` 跃迁去重上报）**：在真实 Chrome 中模拟触发 `CanvasSurfaceBridge.reportWebGlContextUnrecoverable()`（或 `WEBGL_lose_context`）→ 预期仅静默发送 1 条 `kind: "webglUnrecoverable"`（不重复弹 `CommonErrorPanel`），且后续无重复上报。
- [x] **场景 3（防滥用边界探测）**：手工对 `http://localhost:4000/api/client-error` 发送 9 KB 超长 body → 返 `413`；发送非法 JSON → 返 `400`；连续突发 > 10 次同 IP 请求 → 返 `429` 且带 `Retry-After`；访问 `/healthz` → 返 `404`。
- [x] **场景 4（确认脱离管理员私聊 & Discord 冷却）**：登录测试账号后触发运行时错误，核验管理员账号**未收到任何错误私信**；在服务端配置临时本地接收或测试 Webhook 时，验证同签名 10 分钟冷却仅发 1 次并在下一次携带抑制计数。
- [x] 验收完毕后清理临时测试日志与 `allowErrorReportingInDevelop` 调试改动，在本文档末尾补记验收结果。

---

## 8. Phase 3 验收结果记录（2026-12-29）

- **双仓基线提交（`TinyWarsExternals` 零改动）**：
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`b4df44d3`（Phase 1：新增 `/api/client-error` 端点、NLog JSONL 异步滚动日志、Discord 冷却告警及单元测试）
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`bedb25d1`（Phase 2：新增 `AppSessions_ClientErrorReporter`、接入错误源、移除管理员私聊报错与 `MaxErrorLength` 并更新测试）
- **服务端全量构建与测试（`TinyWarsGameServerCs`）**：
  - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`（`0` 警告，`0` 错误，`27.04s`；注：首次不带 `--disable-build-servers -m:1` 时 MSBuild 返回 exit `1` 且 `0` 警告 / `0` 错误，改用 `--disable-build-servers -m:1` 后稳定通过，与 Phase 0D-5b2 验收一致）。
  - `dotnet test Twgs.MainServer.Tests --no-build --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`，**164 / 164** 通过（`0` 失败，`0` 跳过，`6s`）。
  - 经 `--list-tests` 确认已包含 `ClientErrorReportTests` 全部 **10** 项用例及 `NetEndpointAndStartupTests` 全部 **10** 项用例（含参数化用例）。
- **客户端全量回归、静态构建与定向 ESLint（`TinyWarsClientInVite`）**：
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` 错误，`19s`）。
  - `npm test`（`node --experimental-vm-modules --test tests/*.test.mjs`）：exit `0`，**888 / 888** 通过（`0` 失败，`0` 取消，`0` 跳过，`0` todo，`166.90s`）；关键用例均通过，包括 `ClientErrorReporter` 全部 **7** 项（`ok 154`–`ok 160`，含静态 AST 防回退与 barrel 顺序守卫）、`AppCore` 委托与不发管理员私聊（`ok 17`）、`DomainReadModelRegistry` **`84`** 项（`ok 129`、`ok 304`）、重连恢复（`ok 661`、`ok 663`、`ok 679`、`ok 680`、`ok 683`）、`infra-egret-boundary`（`ok 471`）、三层 Barrel 单向依赖与 `Main.ts` 边界（`ok 490`–`ok 492`）、**`97`** 唯一 Push 监听器守卫（`ok 888`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3235` 模块，`1.65s`，总耗时 `22s`；`dist/index.html` 已生成；产出 `rolldown-runtime-XKyaHtl9.js` `0.72 kB`、`index-Bzy44I-8.js` `3.05 kB`、`board-BzRizcFA.js` `467.42 kB`、`legacy-DCwXzHJi.js` `2,703.80 kB`、`core-ZTyt-Jjq.js` `5,979.29 kB`；仅含既有的 >500 kB chunk 体积提示）。
  - `npm run testEgretCircleRef`（`tests/egret-modules.test.mjs`）：exit `0`，**7 / 7** 通过（`0` 失败，`0` 跳过，`12.40s`）。
  - 定向 ESLint（`src/appSessions/ClientErrorReporter.ts`、`src/appSessions/AppCore.ts`、`src/networks/Manager.ts`、`src/uiBridges/LegacyUiShell.ts`、`src/chat/Constants.ts`、`src/internal.ts`）：exit `0`（`0` 错误，`0` 警告）。
- **卫生检查与范围说明**：
  - 本次文档更新前三仓 `git status -sb` 均干净，无临时文件、无泄露 `Logs/` 文件；
  - `Twgs.MainServer/appsettings.json` 与 `appsettings.Development.json` 检索 `ClientErrorWebhookUrl` / `discord.com/api/webhooks` / `discordapp.com/api/webhooks` 为 `0` 命中；
  - 三仓根 `README.md` 均未改动；
  - **Phase 4**（本地真实 `Twgs.MainServer` + Vite + Chrome 四场景 E2E）已完成并记录于第 9 节。

---

## 9. Phase 4 验收结果记录（2026-12-29）

- **运行环境与零代码改动**：
  - 复用预存 MySQL `3306`（PID `6756`）、Vite `5173`（PID `34116`）、调试 Chrome `9222`（PID `35712`）；
  - 在隔离上下文标签页 `27`（`isolatedContext=phase0d5b3-e2e`）访问 `http://127.0.0.1:5173/`，仅在浏览器内存注入 `serverUrl = "ws://localhost:4000"` 与 `AppSessions_ClientErrorReporter.configure({ enabled: true, allowInDevelop: true, getServerUrl: () => Networks_Manager.getServerUrl() })`；
  - 全程未修改任何源码或 `appsettings*.json`（Phase 1 服务端基线 `b4df44d3`，Phase 2 客户端基线 `bedb25d1`，`TinyWarsExternals` 零改动）；
  - 注：`dotnet run` 下 NLog 将 `./Logs/` 解析至 `Twgs.MainServer/bin/Debug/net10.0/Logs/`。
- **场景 1（未登录态跨域 `sendBeacon` / `fetch keepalive` 免预检上报）**：
  - Run A（`DevelopmentA`，未配置 Webhook，启动日志打印 `[ClientErrorReportService] Discord webhook alerting is disabled (no URL configured).`，`GET /healthz` 返 `404` 且无 `Server` 头）下，在 `Login` 页（`isLoggedIn: false`）依次触发 `window.onerror`（`sendBeacon`）、`unhandledrejection`（`sendBeacon`）及 `sendBeacon` 返回 `false` 降级 `fetch keepalive`；
  - 3 次均正常弹出 `CommonErrorPanel`，Network 面板精确记录 **3** 条 `POST http://localhost:4000/api/client-error` 全部返 **`204`**（`reqid=3229/3230/3231`）、**`0`** 条 `OPTIONS` 预检、请求 `Content-Type` 为 `text/plain;charset=utf-8` / `text/plain;charset=UTF-8`、响应含 `Access-Control-Allow-Origin: http://127.0.0.1:5173` 与 `Vary: Origin` 且无 `Server` 头；
  - `client-errors-2026-12-29.jsonl` 新增 **3** 行合法单行 JSON（`route: "Login"`、`reportedUserId: null`、`serverVersion: "DevelopmentA"`、`schemaVersion: 1`、16 位 hex `serverSignature`、`clientIp: "::1"`），主日志 `nlog-all-2026-12-29.log`（492 行）零命中 `Twgs.ClientError` 或测试错误消息。
- **场景 2（WebGL `unrecoverable` 跃迁去重静默上报）**：
  - 连续调用 3 次 `CanvasSurfaceBridge.reportWebGlContextUnrecoverable()`，随后 `reportWebGlContextRestored()` 并于 60s 客户端冷却窗内再次触发 `reportWebGlContextUnrecoverable()`；
  - 全程 `CommonErrorPanel` 保持关闭（`false`），Network 仅新增 **1** 条 `POST` `204`（`reqid=3232`，`0` `OPTIONS`），JSONL 仅新增 **1** 行（总计 4 行，`kind: "webglUnrecoverable"`、`name: "WebGlContextUnrecoverable"`、`webglState: "unrecoverable"`、`route: "Login"`、`reportedUserId: null`、`serverSignature: "767c7e0314f800a7"`），主日志零污染。
- **场景 3（防滥用边界探测）**：
  - `GET /healthz` → `404`（无 `Server` 头）；
  - `GET /api/client-error` → `405`（`Allow: POST, OPTIONS`，无 `Server` 头）；
  - `POST` `Content-Type: application/octet-stream` → `415`；
  - `POST` `9,287` B 超长 body → `413`；
  - `POST` 非法 JSON → `400`；
  - 连续突发 12 次合法 `POST` → 第 1–8 次返 `204`，第 9–12 次返 **`429`** 且带 **`Retry-After: 5`**；
  - JSONL 从 4 行增至 12 行（仅写入 8 条 `204`，被拒的 `415`/`413`/`400`/`429` 请求均未落盘）。
- **场景 4（脱离管理员私聊、服务端运行态安全门控 & Discord 10 分钟冷却验证）**：
  - **Run B（开发态 Webhook 禁发门控 & 登录后零管理员私聊）**：以 `DevelopmentA` 注入 `TWGS_CLIENT_ERROR_WEBHOOK_URL=http://127.0.0.1:18080/webhook` 启动，日志明确打印 `[ClientErrorReportService] Discord webhook alerting is disabled in development mode.`。以非管理员游客测试账号 `userId = 1000029`（经 `Users_Proxy.reqUserSilentLogin(null, false)` 登录，不记录任何密码或 Token）进入 `Lobby`，触发 `window.onerror` → `CommonErrorPanel` 正常弹出，Network 新增 1 条 `POST` `204`（`reqid=3237`，`0` `OPTIONS`），JSONL 新增第 13 行（`kind: "windowError"`、`route: "Lobby"`、`networkStatus: "connected"`、`reportedUserId: 1000029`），主日志零污染；经 `Chat_Gateway.reqGetAllMessages({ forceFull: true })` 与本地 MySQL `TinywarsLegacy.ChatMessage` 双重核验，发往管理员账号 `AdminUserId = 1000001` 的私聊消息增量严格为 **`0`**（基线 `0` → 触发后 `0`），随后正常登出。
  - **Run C（生产态 `Origin` 白名单 & HTTPS Webhook 强制校验）**：通过环境变量临时覆写 `IsDevelop=false`、`ClientErrorAllowedOrigins__0=http://127.0.0.1:5173` 与 `TWGS_CLIENT_ERROR_WEBHOOK_URL=http://127.0.0.1:18080/webhook`（零文件改动），启动日志打印 `Warn` `[ClientErrorReportService] Discord webhook alerting is disabled in production (HTTPS is required).`；实测缺失 `Origin` 返 `403`（无 ACAO）、未授权 `Origin: https://evil.example` 返 `403`（无 ACAO）、白名单 `Origin: http://127.0.0.1:5173` 返 `204`（含 `Access-Control-Allow-Origin: http://127.0.0.1:5173`、`Vary: Origin`，无 `Server` 头）。
  - **Discord 10 分钟同签名冷却与抑制计数**：鉴于生产设计（第 4.1/4.3 节）在 `IsDevelop == true` 下禁发且生产态强制 `https://`（已由 Run B/C 实测确认）并固化 `DiscordCooldown = 10m`，复跑真实 Kestrel 集成测试 `dotnet test Twgs.MainServer.Tests/Twgs.MainServer.Tests.csproj --no-build --disable-build-servers -m:1 --filter "FullyQualifiedName~ClientErrorReportTests" --verbosity normal`：**10 / 10** 通过（`1.56s`），完整验证首次即推（`allowed_mentions.parse == []`、零完整 `clientIp` 泄露）、`+5m` 3 次同签名抑制、`+10m01s` 携带 `(+3 suppressed in last 10m)`、全局 `5/min` 上限、队列满速返 `204` 及停机 `<= 1.5s` drain。
- **清理确认**：
  - 已关闭临时隔离标签页 `27`（保留预存标签页 `4`）；
  - 已停止全部临时启动的 `Twgs.MainServer`（Run A/B/C，端口 `4000`/`11111`/`30001` 已释放，保留预存 MySQL / Vite / 调试 Chrome）；
  - 已删除临时测试生成的 `client-errors-2026-12-29.jsonl`（保留历史 `nlog-all-*.log` 与 `internal-nlog.txt`）；
  - 零源码 / `appsettings*.json` / 根 `README.md` 改动，零密钥或 Token 写入文档。
