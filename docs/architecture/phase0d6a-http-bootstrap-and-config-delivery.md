# Phase 0D-6a：Kestrel 共享 HTTP/CORS 基础设施、`/healthz`、`/api/bootstrap`、`/api/config/{ver}.bin` 与配置单一真源脱钩设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0D-6a**（三仓联动：服务端从 `ClientErrorReportService` 抽离共享 `HttpOriginPolicy` 与 `HttpRateLimiter`、`GcManager` 启动期缓存原始/预压缩 gzip 配置字节与 SHA-256 `ETag`、Kestrel 新增 `GET / HEAD / OPTIONS` 的 `/healthz` + `/api/bootstrap` + `/api/config/{ver}.bin`；`TinyWarsExternals` `ConfigGenerator` 收口为仅写服务端唯一真源、删除 `TinyWarsClientInVite/src/assets/resource/config/` 全部 7 份 `.bin`、新建 `tests/helpers/load-game-config.mjs` 迁移 19 份客户端业务单测；客户端抽离共享 `Urls_Utils.deriveServerHttpUrl`、`AssetLoader` 负向 glob 双重排除 `.bin`、IndexedDB 无损增量升 `v10` 新增 `StoreGameConfig`、`GameConfigs_Provider.GameConfigResource` 升级为 `createLayeredReadResource`、`AppCore.bootstrap()` 并行非阻塞预热 `/api/bootstrap` 与最新配置并在失败时无缝降级既有 WS 链路；以及双仓单测、零 `.bin` 防回退守卫、`dist/` 产物校验、管道规则文档同步与本地 `Twgs.MainServer` + 真实 Chrome 4 场景 E2E 验收）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-30 `/grill-me` 6 项核心决策已全部锁定为 **`1A / 2A / 3C / 3b-A / 4A / 5A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（基线提交：Server `5d6f50b5`、Externals `e674708ce`、Client `b1e006dd` + `0bc459e9` + Phase 4 文档/验收回写；详见 §8）。
>
> **前置基线**：`0A`～`0E-4b2b`、`0D-1`～`0D-5c` 已完成（Client `9ac1b517` / Server `b4df44d3` / Externals `a62d5bd6e`）。
>
> **后续关联路线（已锁定执行顺序）**：
> - `0D-6b`：多标签会话一致性、`LogoutTypeId` 扩充、`NmhGmSetUserPrivilege` 封禁撤会话、`MsgCommonServerDisconnect` 恢复策略（可联动 `/healthz` 探活）、`BroadcastChannel` 跨 Tab 同步与 `IndexedDbAccessor` 健康态 Store / 跨 Tab 缓存失效。
> - `0E-4c`：Core 侧统一 `openLegacyPanel` / `closeLegacyPanel` 懒打开门面、`AllSkins.json` 移出 `AssetLoader` 通配 glob、`eslint.config.ts`（`ignores: ["dist/**"]` + React 规则边界）、`utils/publisher/index.js` 严格替换断言与 `index.html` / `DomHost` 防 Tailwind Preflight 冲垮预整备。
> - `npm install react react-dom tailwindcss`：启动 React-First 最小壳与垂直切片迁移。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（5 项）

基于三仓当前源码核实（基线 Client `9ac1b517` / Server `b4df44d3` / Externals `a62d5bd6e`），在启动 React-First 首屏改造前，HTTP 引导、游戏配置交付与多仓配置真源存在以下 5 项实测缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **CORS / Origin 校验与 IP 令牌桶限流紧耦合在 `ClientErrorReportService` 内部** | [ClientErrorReportService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L45), [L388-L452](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L388-L452), [L704-L740](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L704-L740), [L790](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L790)；[NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs#L18-L43) | 新增 `/healthz`、`/api/bootstrap`、`/api/config/{ver}.bin` 时无法直接复用 Origin 策略与令牌桶，也缺乏面向公开只读接口的 `ACA-Origin: *` 响应辅助。 |
| 2 | **服务端缺乏 `/healthz`、`/api/bootstrap` 与 `/api/config/{ver}.bin` 端点，`GcManager` 未缓存编码字节/gzip/哈希** | [NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs#L31-L34) 对非 `"/"` 且非 `/api/client-error` 路径一律返回 `404`；[GcManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/GameConfig/GcManager.cs#L17-L74) 启动时反序列化后丢弃原始字节 | 运维与未来 `0D-6b` 浏览器断连恢复无探活端点；客户端首屏必须等 WS 建连后再拉取 `latestConfigVersion` 与初始时钟；配置更新无法走 HTTP 边缘缓存与热交付。 |
| 3 | **客户端仍打包静态 `FullConfig*.bin`（7 份共 1,068,994 字节 / ~1.02 MiB），无 IDB 持久化与 HTTP 拉取** | [src/gameConfigs/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts#L28-L39) 调 `Helpers_AssetLoader.fetchBinary("resource/config/FullConfig${version}.bin")`；[src/helpers/AssetLoader.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/AssetLoader.ts#L3-L9) 用 eager 通配 glob 打入全部 7 份 `.bin` 映射；[src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L503-L525)（`v9`）无配置存储表 | 每次发布平衡性配置修改都迫使前端重新构建发版；`core-*.js` 中残留 `FullConfig` 映射字符串；缺乏按哈希校验的本地持久化缓存。 |
| 4 | **`ConfigGenerator` 双写双仓，19 份客户端业务单测直接读盘 `src/assets/resource/config/`** | [ConfigGenerator/index.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ConfigGenerator/index.ts#L265-L269) 与 [ConfigGenerator/index.js](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ConfigGenerator/index.js#L265-L269) 同时写入客户端与服务端目录；19 份业务单测直接 `readFileSync('../src/assets/resource/config/FullConfig*.bin')`（清单见 §4.3） | 双仓重复保存 7 份二进制（共 1.02 MiB）易产生版本漂移，且客户端 `src/assets/` 混入仅服务端/测试需要的静态配置副本。 |
| 5 | **WS→HTTP URL 推导散落在 `ClientErrorReporter` 内，且 `AppCore.bootstrap()` 未并行预热 HTTP bootstrap** | [ClientErrorReporter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/ClientErrorReporter.ts#L106-L138) 私自实现 `deriveEndpointUrl`；[src/urls/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/urls/Utils.ts#L1-L8) 仅有 `checkIsValidHttp`；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L211-L240) 在 `LocalData_Storage.init()` 期间未并行发起引导预热 | 后续 HTTP 接口（bootstrap、config、未来扩展）会重复实现协议与路径拼接；浪费登录页加载与 WS 握手的并行预热窗口。 |

> [!NOTE]
> **实测体积核查**：`TinyWarsClientInVite/src/assets/resource/config/` 当前包含 7 份二进制文件：`FullConfigA0000000.bin`（125,707 B）、`FullConfigB0000000.bin`（130,803 B）、`FullConfigB0000001.bin`（192,078 B）、`FullConfigB0000002.bin`（192,076 B）、`FullConfigB0000003.bin`（204,828 B）、`FullConfigC0000000.bin`（93,288 B）、`FullConfigD0000000.bin`（130,214 B），合计 **1,068,994 字节**（约 1.02 MiB）。另外 `tests/` 中有 19 份业务单测直接读盘读取上述文件，另有 3 份读模型/基础设施测试（`domain-read-models-m3.test.mjs`、`domain-read-models-lifecycle.test.mjs`、`infra-batch1.test.mjs`）mock 了 `AssetLoader` / `resource/config/FullConfig*`。

### 1.2 已锁定决策表（2026-12-30，`1A / 2A / 3C / 3b-A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：服务端共享 CORS/Origin 与 WS 边界** | **方案 A** | 从 [ClientErrorReportService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs) 抽离共享 `HttpOriginPolicy`（复用 `ServerConfiguration.ClientUrl` + `ClientErrorAllowedOrigins` + `IsDevelop` loopback，不改 `ServerConfiguration` 破坏兼容性）与共享 `HttpCorsHelper`；写入型 `POST /api/client-error`（及未来写接口）维持严格白名单 + 动态回显 `Access-Control-Allow-Origin` + `Vary: Origin`；公开只读 `GET /healthz`、`GET /api/bootstrap`、`GET /api/config/{ver}.bin` 返回 `Access-Control-Allow-Origin: *`（兼容 Cloudflare 边缘缓存、运维探针与 APK WebView）；`/` WebSocket 握手暂不加 Origin 拦截。 |
| **决策 2：`GET /healthz` 与 `GET /api/bootstrap` 契约** | **方案 A** | 均直接读服务端内存态（零 DB / 零 Orleans Grain）。`GET / HEAD / OPTIONS /healthz` 绕过裸 503 门控，就绪返回 `200 {"status":"ok"}`，未就绪/停机排空返回 `503 {"status":"unavailable"}`，两者均带 `Access-Control-Allow-Origin: *` 与 `Cache-Control: no-store`（确保浏览器断连探活无跨域错）。`GET / HEAD / OPTIONS /api/bootstrap` 返回 `{ schemaVersion: 1, serverVersion, latestConfigVersion, serverTimestamp, configHashes }`（`configHashes` 为当前服 `ConfigPrefix` 已加载版本的 `version -> sha256Hex` 映射），配宽松只读 IP/全局令牌桶限流与 `Cache-Control: no-store`（503 时同样带 `ACA-Origin: *` 与 `no-store`）。 |
| **决策 3：`GET /api/config/{ver}.bin`、前端 IDB 持久化与打包脱钩** | **方案 C** | 服务端 `GcManager.init()` 缓存当前前缀已加载版本的 `RawBytes`、预压缩 `GzipBytes`、`Sha256Hex` 与弱 `ETag`（`W/"<sha256>"`）；新增 `GET / HEAD / OPTIONS /api/config/{ver}.bin`，支持 `If-None-Match`（RFC 9110 弱比较，兼容强/弱 ETag）→ `304`、`Accept-Encoding: gzip`（配 `Content-Encoding: gzip` + `Vary: Accept-Encoding`）、`Access-Control-Allow-Origin: *` + `Access-Control-Expose-Headers: ETag` + 宽松只读限流；查询串 `?h=<prefix>`（长度 `>= 8` 且匹配当前 `Sha256Hex` 前缀）返回 `Cache-Control: public, max-age=31536000, immutable`，否则返回 `Cache-Control: public, max-age=60, must-revalidate` 防误污染长缓存。前端 `LocalData_Utils.getNewDatabaseVersion()` 无损增量升级 `9 → 10`，`LocalData_Storage` 新增 `StoreGameConfig`（`Store1<string, CachedGameConfigData, EncodedCachedGameConfigData>`，用 `Helpers_Gzip` 压缩存 `{ sha256, compressedBytes }`，零清既有 19 表）；`GameConfigs_Provider.GameConfigResource` 升级为 `createLayeredReadResource`；删除 `TinyWarsClientInVite/src/assets/resource/config/` 及全部 7 份 `.bin`，并在 `AssetLoader.ts` 加负向 glob `!../assets/resource/config/*.bin` 双重保险；同步修改 `TinyWarsExternals/utils/ConfigGenerator/index.ts` 与 `index.js` 停写客户端目录。 |
| **决策 3b：19 份客户端业务单测夹具来源** | **方案 A** | `ConfigGenerator` 仅输出到唯一真源 `TinyWarsGameServerCs/Resource/GameConfiguration/`；客户端新建公共测试助手 `tests/helpers/load-game-config.mjs`（与 `tests/helpers/load-common-text.mjs` 同风格），默认解析同级 `../../TinyWarsGameServerCs/Resource/GameConfiguration/`（支持环境变量 `TW_GAME_CONFIG_DIR` 覆盖），迁移全部 19 份直接读盘的客户端业务单测，并适配 3 份读模型/基础设施测试（`domain-read-models-m3.test.mjs`、`domain-read-models-lifecycle.test.mjs`、`infra-batch1.test.mjs`）。 |
| **决策 4：客户端启动期 `/api/bootstrap` 接线与 URL 推导收口** | **方案 A** | 在 [src/urls/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/urls/Utils.ts) 新增共享纯函数 `deriveServerHttpUrl(serverUrl, pathname, query?)`（`ClientErrorReporter.deriveEndpointUrl` 改为委托调用保持既有测试 100% 兼容）；严格保持 `DomainReadModelRegistry` 为 **`84` 项** 与三份 Barrel 零改动；在 `AppCore.bootstrap()` 新增可选开关 `prefetchHttpBootstrap?: boolean`（默认 `true`），在 `Networks_Manager.checkAndOverrideGameVersion()` 后与 `LocalData_Storage.init()` 并行非阻塞发起单飞 `GameConfigs_Provider.fetchHttpBootstrap()`（5s 超时、`credentials: "omit"`），成功后写入 `latestConfigVersion` + `configHashes`、调用 `Timer_TimerModel.checkAndUpdateServerTimestamp(serverTimestamp)` 初校时钟，并待 IDB 就绪后后台 `GameConfigResource.ensureLoaded(latestConfigVersion)`；任何失败仅 `Logger.warn`、零弹窗、零阻断，无缝降级既有 WS 链路（`MsgCommonLatestConfigVersion` / `MsgCommonHeartbeat`）。 |
| **决策 5：守卫、管道规则同步与真机 E2E 验收** | **方案 A** | 服务端新增 `HttpBootstrapAndConfigTests.cs` 并适配 `NetEndpointAndStartupTests.cs`（原 `/healthz -> 404` 断言更新为 `200/503`）与 `KestrelTestServer.cs`；客户端新增 `tests/http-bootstrap-and-config.test.mjs`、迁移 19 份业务单测、适配 3 份读模型/基础设施单测与 `app-core-bootstrap.test.mjs`；在 `tests/infra-egret-boundary.test.mjs` 补防回退守卫（禁止 `src/` 出现 `resource/config/FullConfig`、断言 `src/assets/resource/config` 不存在 `.bin`）；构建后校验 `dist/assets/` 零 `FullConfig*.bin`；实施期同步更新 `TinyWarsClientInVite/AGENTS.md`（L12）与 `.agents/skills/tinywars-proto-config-pipeline/SKILL.md`（L31）；完成本地 `Twgs.MainServer` + 真实 Chrome（`chrome-devtools-local` MCP）4 场景 E2E（覆盖 `vite dev` 与 `vite preview`）。 |

### 1.3 明确非目标与红线

- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm / NuGet 包，不新增 `src/react/**`。
- **零** `CommonProto.proto`、`MessageCodes`、`ServerErrorCode`、`ClientErrorCode` 改动；**零** MySQL 表结构迁移；**零** Orleans Grain 改动。
- **零**三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）导出清单与顺序改动。
- **严格保持** `AppSessions_DomainReadModelRegistry` 注册清单为 **`84` 项**，客户端 Push 监听器严格保持 **`23` 文件 / `97` 条唯一 Push**。
- **不破坏** `ServerConfiguration` 存量反序列化兼容性（不重命名 `ClientErrorAllowedOrigins`，不新增 `MinClientVersion` / `MaintenanceMessage` 字段）。
- **不在** `0D-6a` 中剥离 `AllSkins.json`（留待 `0E-4c`），也**不在** `/` WebSocket 握手中新增 Origin 拦截。
- **不涉及** `0D-6b`（`LogoutTypeId` 扩充、GM 封禁撤会话、`MsgCommonServerDisconnect` 恢复动作、`BroadcastChannel` 跨 Tab 同步、`IndexedDbAccessor` 健康态 Store 与跨 Tab 缓存失效）。
- **不修改**任何 `.exml`、`AllSkins.json`、`default.res.json`、仓库根 `README.md`；**不手改**任何生成产物；未经用户明确指令**不执行** `git stage` / `git commit` / `git push`。

---

## 2. 三仓受影响文件精确审计表、既有守卫与 Tri-barrel/TDZ 核验、目标架构拓扑图

### 2.1 三仓受影响文件精确审计表

| 仓库 | 性质 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| `TinyWarsGameServerCs` | 修改 | [Twgs.Common/src/GameConfig/GcManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/GameConfig/GcManager.cs) | 启动加载当前 `ConfigPrefix` 版本时缓存 `EncodedGameConfigEntry`（`RawBytes` / 预压缩 `GzipBytes` / `Sha256Hex` / 弱 `ETag`），暴露 `getEncodedGameConfig` 与 `getAllEncodedConfigHashes` |
| `TinyWarsGameServerCs` | 新建 | `Twgs.MainServer/src/Net/HttpOriginPolicy.cs` | 从 `ClientErrorReportService` 抽离 `buildAllowedOrigins` / `tryValidateOriginHeader` / `formatCanonicalOrigin` 及公开只读 `applyPublicReadCorsHeaders` 与严格写入 `applyStrictWriteCorsHeaders` |
| `TinyWarsGameServerCs` | 新建 | `Twgs.MainServer/src/Net/HttpRateLimiter.cs` | 抽离可复用的 IP LRU + 全局 `TokenBucket` 限流器，供写入端与公开只读端各自持有独立实例 |
| `TinyWarsGameServerCs` | 新建 | `Twgs.MainServer/src/Net/HttpBootstrapAndConfigOptions.cs` | 集中定义 `/healthz`、`/api/bootstrap`、`/api/config/` 路径前缀、只读限流参数与 `?h=` 最小前缀长度（`8`） |
| `TinyWarsGameServerCs` | 新建 | `Twgs.MainServer/src/Net/HttpBootstrapAndConfigService.cs` | 实现 3 个公开只读端点（支持注入 `IGameConfigDeliverySnapshot` 与 `TimeProvider` 便于并行 xUnit 隔离测试，零污染静态 `GcManager`） |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs) | 复用 `HttpOriginPolicy` 与 `HttpRateLimiter`，保持既有写入校验、状态码、CORS 与告警语义 100% 不变 |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Net/NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs) | `/healthz` 绕过裸 503 门控；新增 `/api/bootstrap` 与 `/api/config/{ver}.bin` 分流；保留 `/other -> 404`、`/` 普通 HTTP `-> 400` 与 `503` 门控 |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer/src/Program.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Program.cs) | 注册 `HttpBootstrapAndConfigOptions` 与 `HttpBootstrapAndConfigService` 单例并传入 `mapWebSocketEndpoint` |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs) | 增加可选参数注入 `HttpBootstrapAndConfigOptions`、`IGameConfigDeliverySnapshot`、`TimeProvider` 与 `enableBootstrapAndConfigEndpoints`（既有测试默认行为兼容） |
| `TinyWarsGameServerCs` | 修改 | [Twgs.MainServer.Tests/NetEndpointAndStartupTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/NetEndpointAndStartupTests.cs) | 将 L58 原 `/healthz -> 404` 断言更新为 `200`（就绪）与 `503`（未就绪，含 `ACA-Origin: *` 与 `no-store`） |
| `TinyWarsGameServerCs` | 新建 | `Twgs.MainServer.Tests/HttpBootstrapAndConfigTests.cs` | 全量覆盖 `/healthz`、`/api/bootstrap`、`/api/config/{ver}.bin` 与共享 `HttpOriginPolicy` / `HttpRateLimiter` |
| `TinyWarsExternals` | 修改 | [utils/ConfigGenerator/index.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ConfigGenerator/index.ts#L265)<br>[utils/ConfigGenerator/index.js](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ConfigGenerator/index.js#L265) | 移除写入 `../../../TinyWarsClientInVite/src/assets/resource/config/${newFilename}.bin` 的语句，仅输出至服务端唯一真源 `../../../TinyWarsGameServerCs/Resource/GameConfiguration/` |
| `TinyWarsClientInVite` | 删除 | `src/assets/resource/config/FullConfig*.bin`（7 份）及空目录 | 彻底移除客户端静态配置副本（共 1,068,994 字节） |
| `TinyWarsClientInVite` | 修改 | [src/urls/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/urls/Utils.ts) | 新增共享纯函数 `deriveServerHttpUrl(serverUrl, pathname, query?)` |
| `TinyWarsClientInVite` | 修改 | [src/appSessions/ClientErrorReporter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/ClientErrorReporter.ts#L106-L138) | `deriveEndpointUrl` 改为委托 `Urls_Utils.deriveServerHttpUrl(serverUrl, ENDPOINT_PATH)`（保持导出签名与既有单测 100% 兼容） |
| `TinyWarsClientInVite` | 修改 | [src/helpers/AssetLoader.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/AssetLoader.ts#L3-L9) | 将 `import.meta.glob` 改为 `["../assets/**/*.*", "!../assets/resource/config/*.bin"]` 双重保险 |
| `TinyWarsClientInVite` | 修改 | [src/localData/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Utils.ts#L15-L17) | `getNewDatabaseVersion()` 从 `9` 升至 `10` |
| `TinyWarsClientInVite` | 修改 | [src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L497-L525) | 新增 `CachedGameConfigData`、`EncodedCachedGameConfigData` 与 `StoreGameConfig` 并追加至 `STORAGE_SCHEMA.stores`（`migrations: []`，零清既有 19 表） |
| `TinyWarsClientInVite` | 修改 | [src/gameConfigs/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts) | 新增 `fetchHttpBootstrap()`、`getCachedConfigHash()`、`setRuntimeAdapterForTest()`、`resetForTest()`；`GameConfigResource` 升级为 `createLayeredReadResource` 结合 `configHashes`、`WeakMap` 与 HTTP `/api/config/{ver}.bin` |
| `TinyWarsClientInVite` | 修改 | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L92), [L211-L240](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L211-L240), [L340-L417](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L340-L417) | 新增 `prefetchHttpBootstrap?: boolean`（默认 `true`），并行非阻塞预热 `/api/bootstrap` 并在 IDB 就绪后预加载最新配置；`resetForTest()` 递增 `_bootstrapGeneration` 并调 `GameConfigs_Provider.resetForTest?.()` |
| `TinyWarsClientInVite` | 新建 | `tests/helpers/load-game-config.mjs` | 公共测试夹具助手：默认读同级 `../../TinyWarsGameServerCs/Resource/GameConfiguration/`（支持 `TW_GAME_CONFIG_DIR` 覆盖） |
| `TinyWarsClientInVite` | 新建 | `tests/http-bootstrap-and-config.test.mjs` | 覆盖 `Urls_Utils.deriveServerHttpUrl`、`StoreGameConfig` 编解码与损坏驱逐、`fetchHttpBootstrap` 单飞/超时/降级、`GameConfigResource` 分层缓存/哈希命中/热修失效/并发/离线回退 |
| `TinyWarsClientInVite` | 迁移 | 19 份客户端业务单测（精确清单见 §4.3） | 由 `readFileSync('../src/assets/resource/config/...')` 统一迁移至 `tests/helpers/load-game-config.mjs` |
| `TinyWarsClientInVite` | 适配 | [tests/domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs#L320-L430)<br>[tests/domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L60-L72)<br>[tests/infra-batch1.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-batch1.test.mjs#L384-L450)<br>[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs) | 适配 `GameConfigResource` HTTP 分层缓存、`AssetLoader` 排除 `.bin` 以及 `AppCore` 新增 `prefetchHttpBootstrap` 行为 |
| `TinyWarsClientInVite` | 扩展 | [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | 新增零 `.bin` 防回退守卫（断言 `src/assets/resource/config` 不存在 `.bin`，禁止 `src/` 重新出现 `resource/config/FullConfig` 字符串引用） |
| `TinyWarsClientInVite` | 同步 | [AGENTS.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/AGENTS.md#L12)<br>[SKILL.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/.agents/skills/tinywars-proto-config-pipeline/SKILL.md#L31) | 实施阶段更新文档，去掉已删除的 `src/assets/resource/config/*.bin` 产物描述（注明仅服务端真源与 HTTP 交付） |

> [!NOTE]
> 三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）**零改动**；`TinyWarsClientInVite/src/assets/resource/AllSkins.json` **零改动**（剥离计划归属 `0E-4c`）；`TinyWarsGameServerCs/Twgs.Common/src/ServerConfigurations/ServerConfiguration.cs` **零改动**。

### 2.2 Tri-barrel 导出顺序、零 TDZ 与既有守卫核验

以下相关导出在 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 中的精确行号已核实：

- L19：`export * as Helpers_AssetLoader from "./helpers/AssetLoader.ts";`
- L354：`export * as GameConfigs_Gateway from "./gameConfigs/Gateway.ts";`
- L355：`export * as GameConfigs_Provider from "./gameConfigs/Provider.ts";`
- L375：`export * as AppSessions_ClientErrorReporter from "./appSessions/ClientErrorReporter.ts";`
- L376：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`
- L403：`export * as LocalData_Storage from "./localData/Storage.ts";`
- L451：`export * as Networks_Manager from "./networks/Manager.ts";`
- L530：`export * as Timer_TimerModel from "./timer/TimerModel.ts";`
- L572：`export * as Urls_Utils from "./urls/Utils.ts";`

**零 TDZ 保证**：
- `GameConfigs_Provider`（L355）早于 `LocalData_Storage`（L403）、`Networks_Manager`（L451）、`Timer_TimerModel`（L530）与 `Urls_Utils`（L572）；`AppSessions_ClientErrorReporter`（L375）早于 `Urls_Utils`（L572）。
- 因此 `Provider.ts` 与 `ClientErrorReporter.ts` 均**严禁**在模块顶层读取 `LocalData_Storage`、`Networks_Manager`、`Timer_TimerModel` 或 `Urls_Utils`——全部仅在运行时函数体 / 回调闭包内惰性访问，顶层零前向运行时依赖（实施后以 `tests/internal-modules.test.mjs` 复核）。

**既有守卫红线清单**：
1. [NetEndpointAndStartupTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/NetEndpointAndStartupTests.cs#L57-L58)：原断言 `GET /healthz` 返回 `404`；本单需显式更新为验证就绪 `200` / 未就绪 `503`（同时完整保留 `/other -> 404`、`/` 普通 HTTP `-> 400`、`AddServerHeader = false` 与未就绪前 `/` 返回 `503`）。
2. `tests/domain-read-models-lifecycle.test.mjs`：`DomainReadModelRegistry` 注册总数必须严格保持 **`84` 项**（`GameConfigs_Provider` 继续仅注册 `LatestVersionResource` 与 `GameConfigResource`，不新增注册项）。
3. `tests/ws-rpc-manager.test.mjs`：客户端 Push 监听器严格保持 **`23` 文件 / `97` 条唯一 Push**。
4. `tests/indexed-db-accessors.test.mjs`：已动态读取 `LocalData_Utils.getNewDatabaseVersion()`，升至 `10` 后既有断言自动兼容，仍需全量复跑确认。
5. `tests/infra-egret-boundary.test.mjs`：`src/gameConfigs/`、`src/appSessions/`、`src/urls/`、`src/localData/` 均属 Core 层，严禁引入任何 `Egret_*`、`Stages_*`、`Ui_*`、`GamePanels_*`。

### 2.3 目标架构拓扑与四场景核心时序图

```mermaid
flowchart TD
    subgraph Externals["TinyWarsExternals (生成器)"]
        CG["ConfigGenerator (index.ts / index.js)\n仅写入服务端唯一真源"]
    end

    subgraph Server["TinyWarsGameServerCs (Kestrel 4001~4005)"]
        CFG_DIR["Resource/GameConfiguration/FullConfig*.bin\n(唯一二进制真源)"]
        GCM["GcManager\nEncodedGameConfigEntry (Raw / Gzip / SHA-256 / ETag)"]
        HOP["HttpOriginPolicy\n(严格白名单 + 公开只读 ACA-Origin: *)"]
        HRL["HttpRateLimiter\n(IP LRU + 全局 TokenBucket)"]
        NE["NetEndpointExtensions (503 门控 + 路径分流)"]
        HZ["GET/HEAD/OPTIONS /healthz\n(绕过裸 503 门控)"]
        BS["GET/HEAD/OPTIONS /api/bootstrap\n(no-store + configHashes)"]
        DL["GET/HEAD/OPTIONS /api/config/{ver}.bin\n(gzip / ETag 304 / ?h= immutable)"]
        CER_S["POST/OPTIONS /api/client-error\n(严格白名单 + 独立限流)"]
        WS_S["/ (WebSocket tw-rpc-v1)\n(Origin 暂不拦截)"]

        CG --> CFG_DIR --> GCM
        GCM --> BS
        GCM --> DL
        HOP --> CER_S
        HOP --> HZ
        HOP --> BS
        HOP --> DL
        HRL --> CER_S
        HRL --> BS
        HRL --> DL
        NE --> HZ
        NE --> BS
        NE --> DL
        NE --> CER_S
        NE --> WS_S
    end

    subgraph Client["TinyWarsClientInVite (Core 层)"]
        URL["Urls_Utils.deriveServerHttpUrl()"]
        CER_C["AppSessions_ClientErrorReporter"]
        AC["AppSessions_AppCore.bootstrap()\n(并行非阻塞预热)"]
        GCP["GameConfigs_Provider\n(fetchHttpBootstrap + LayeredReadResource)"]
        IDB["LocalData_Storage (IDB v10)\nStoreGameConfig (sha256 + deflate bytes)"]
        AL["AssetLoader\n(!../assets/resource/config/*.bin)"]
        TM["Timer_TimerModel\n(初校 serverTimestamp)"]
        WSC["WS 链路\n(MsgCommonLatestConfigVersion / Heartbeat)"]

        AC -->|"并行启动"| GCP
        AC -->|"并行启动"| IDB
        GCP --> URL
        CER_C --> URL
        GCP -->|"写入初校"| TM
        GCP <-->|"sha256 校验 / 落盘"| IDB
        GCP -.->|"失败静默降级"| WSC
        AL -.->|"dist/ 零 .bin"| GCP
    end

    subgraph ClientTests["Client 测试夹具"]
        HLP["tests/helpers/load-game-config.mjs\n(默认读同级服务端目录, 支持 TW_GAME_CONFIG_DIR)"]
        T19["19 份业务单测"]
        CFG_DIR -.-> HLP --> T19
    end

    GCP -->|"HTTP GET (credentials: omit)"| BS
    GCP -->|"HTTP GET (?h=prefix)"| DL
    CER_C -->|"POST"| CER_S
```

```mermaid
sequenceDiagram
    participant App as "AppCore.bootstrap()"
    participant Provider as "GameConfigs_Provider"
    participant IDB as "StoreGameConfig (IDB v10)"
    participant Server as "Kestrel HTTP"
    participant WS as "WS 链路 (兜底)"

    rect rgb(235, 245, 255)
        Note over App,Server: 场景 A：首次冷启（IDB 空）并行预热
        par 并行初始化
            App->>IDB: "LocalData_Storage.init() (v9 -> v10 无损加表)"
        and
            App->>Provider: "fetchHttpBootstrap() -> GET /api/bootstrap"
            Provider->>Server: "GET /api/bootstrap"
            Server-->>Provider: "200 { schemaVersion: 1, latestConfigVersion, serverTimestamp, configHashes }"
            Provider->>App: "setLatestConfigVersion + 初校 Timer_TimerModel"
        end
        App->>Provider: "IDB 就绪后 ensureLoaded(latestConfigVersion)"
        Provider->>IDB: "getData(ver) -> null"
        Provider->>Server: "GET /api/config/{ver}.bin?h={sha256[0..12]}"
        Server-->>Provider: "200 (gzip + ETag + immutable)"
        Provider->>Provider: "FullConfig.decode 校验合法性 + WeakMap 记录 sha256"
        Provider->>IDB: "异步写入 { sha256, compressedBytes }"
    end

    rect rgb(240, 253, 244)
        Note over App,Server: 场景 B：刷新热启（IDB 哈希命中）
        App->>Provider: "GET /api/bootstrap -> configHashes[ver] = H1"
        Provider->>IDB: "getData(ver) -> { sha256: H1, rawBytes }"
        Note over Provider,Server: "isLocalFresh === true -> 零 /api/config/*.bin 请求"
    end

    rect rgb(255, 247, 237)
        Note over App,Server: 场景 C：同版本号热修（哈希 H1 -> H2）
        App->>Provider: "GET /api/bootstrap -> configHashes[ver] = H2"
        Provider->>IDB: "getData(ver) -> { sha256: H1 } != H2"
        Provider->>Server: "GET /api/config/{ver}.bin?h={H2[0..12]} (穿透 immutable)"
        Server-->>Provider: "200 (新字节 + ETag W/\"H2\")"
        Provider->>IDB: "覆盖写入 H2"
    end

    rect rgb(254, 242, 242)
        Note over App,WS: 场景 D：/api/bootstrap 失败或超时静默降级
        App->>Provider: "GET /api/bootstrap (5s 超时 / 503 / 断网)"
        Provider-->>App: "Logger.warn -> 返回 null (零弹窗、零阻断 gotoLogin)"
        WS->>App: "WS 建连后 MsgCommonLatestConfigVersion / Heartbeat 接管"
        Note over Provider,IDB: "若后续调用 getGameConfig(ver): expectedHash=null 可复用本地 IDB 或无参拉取 /api/config/{ver}.bin"
    end
```

---

## 3. 改造项 1（服务端）：共享 Origin/CORS/限流设施、`GcManager` 内存缓存与 3 个只读 HTTP 端点

### 3.1 `Twgs.MainServer/src/Net/HttpOriginPolicy.cs`（新建）

从 [ClientErrorReportService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L388-L435), [L704-L740](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L704-L740), [L790](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L790) 原样抽离并增强：

- `buildAllowedOrigins(ServerConfiguration configuration, ILogger logger): HashSet<string>`：复用 `configuration.ClientUrl` 与 `configuration.ClientErrorAllowedOrigins`（零改动 `ServerConfiguration` 类）。
- `tryValidateOriginHeader(StringValues originValues, HashSet<string> allowedOrigins, bool isDevelop, out string? corsOrigin): bool`：保持现有全部严格规则（拒绝 `"null"`、多值、尾斜杠、userinfo/query/fragment/非根路径/空白；`isDevelop` 下允许缺失 `Origin` 与 loopback 任意端口）。
- `formatCanonicalOrigin(Uri uri): string`。
- `applyStrictWriteCorsHeaders(HttpResponse response, string? corsOrigin, bool isPreflight)`: 设置 `Vary: Origin`，命中白名单时回显 `Access-Control-Allow-Origin`，preflight 时设置 `Allow-Methods` / `Allow-Headers` / `Max-Age`。
- `applyPublicReadCorsHeaders(HttpResponse response, bool isPreflight, string? exposeHeaders = null)`:
  - 始终设置 `Access-Control-Allow-Origin: *`；
  - 若 `exposeHeaders` 非空，设置 `Access-Control-Expose-Headers`（如 `/api/config/{ver}.bin` 暴露 `ETag`）；
  - preflight（`OPTIONS`）设置 `Access-Control-Allow-Methods: GET, HEAD, OPTIONS`、`Access-Control-Allow-Headers: If-None-Match`、`Access-Control-Max-Age: 86400`。

### 3.2 `Twgs.MainServer/src/Net/HttpRateLimiter.cs`（新建）

从 [ClientErrorReportService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L45-L64), [L437-L476](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Telemetry/ClientErrorReportService.cs#L437-L476) 抽离可复用线程安全限流器：

```csharp
public sealed class HttpRateLimiter {
    public HttpRateLimiter(
        double perIpCapacity,
        double perIpRefillPerSecond,
        int    maxTrackedIps,
        double globalCapacity,
        double globalRefillPerSecond,
        DateTimeOffset initialUtcNow
    );

    public bool tryConsume(string clientIp, DateTimeOffset now);
}
```

- `ClientErrorReportService` 与 `HttpBootstrapAndConfigService` 各自持有独立 `HttpRateLimiter` 实例，避免错误上报限流与启动引导/配置读取相互抢占配额。
- 构造参数校验（容量/LRU 上限 `> 0`，补水速率 `>= 0`），直接复用 `NetClientConnection.resolveClientIp(context, isDevelop)` 提取真实 IP（[NetClientConnection.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetClientConnection.cs#L71-L98)）。

### 3.3 `Twgs.Common/src/GameConfig/GcManager.cs`（修改）

新增只读编码缓存记录与查询接口：

```csharp
public sealed record EncodedGameConfigEntry(
    string Version,
    byte[] RawBytes,
    byte[] GzipBytes,
    string Sha256Hex,
    string ETag
);
```

- 在 [GcManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/GameConfig/GcManager.cs#L28-L41) 的主加载循环（仅限当前服 `configPrefix`）中：
  1. `var rawBytes = await File.ReadAllBytesAsync(configFilename);`
  2. 先用 `FullConfig.Parser.ParseFrom(rawBytes)` 完成校验与 `AllConfigurations[versionText]` 构造；
  3. 计算 `var sha256Hex = Convert.ToHexStringLower(SHA256.HashData(rawBytes));` 与弱 `ETag = $"W/\"{sha256Hex}\""`；
  4. 启动期使用 `GZipStream(..., CompressionLevel.Optimal, leaveOpen: true)` 预压缩一次生成 `gzipBytes`；
  5. 存入 `EncodedConfigurations[versionText] = new EncodedGameConfigEntry(versionText, rawBytes, gzipBytes, sha256Hex, eTag)`（**不**缓存 `validateAllConfigurations()` 中的跨前缀版本）。
- 对外新增：
  - `public static EncodedGameConfigEntry? getEncodedGameConfig(string version)`
  - `public static IReadOnlyDictionary<string, string> getAllEncodedConfigHashes()`（返回当前服前缀的 `version -> sha256Hex` 只读快照或 `Dictionary` 副本，确保调用方零并发修改风险）。
- **注意**：`init()` 重新调用时先 `AllConfigurations.Clear(); EncodedConfigurations.Clear();`（防止旧测试残留脏版本）。

### 3.4 `HttpBootstrapAndConfigOptions.cs` & `HttpBootstrapAndConfigService.cs`（新建）

新建于 `Twgs.MainServer/src/Net/`：

```csharp
public sealed class HttpBootstrapAndConfigOptions {
    public const string HealthzEndpointPath   = "/healthz";
    public const string BootstrapEndpointPath = "/api/bootstrap";
    public const string ConfigPathPrefix      = "/api/config/";
    public const string ConfigPathSuffix      = ".bin";
    public const int    MinHashPrefixLength   = 8;

    public double PerIpCapacity         { get; init; } = 30d;
    public double PerIpRefillPerSecond  { get; init; } = 2.0d;
    public int    MaxTrackedIps         { get; init; } = 4096;
    public double GlobalCapacity        { get; init; } = 300d;
    public double GlobalRefillPerSecond { get; init; } = 60.0d;
}

public interface IGameConfigDeliverySnapshot {
    string                                 getLatestConfigVersion();
    EncodedGameConfigEntry?                getEncodedGameConfig(string version);
    IReadOnlyDictionary<string, string>    getAllEncodedConfigHashes();
}
```

默认实现 `GcManagerDeliverySnapshot` 委托静态 `GcManager`；xUnit 测试可注入内存假快照 + `FakeTimeProvider` 实现并行隔离、零污染静态 `GcManager`。

#### 3 个端点精确 HTTP 契约

| 端点 | 允许方法 | 503 门控 | 限流 | 关键响应头与语义 |
| :--- | :--- | :--- | :--- | :--- |
| `/healthz` | `GET`, `HEAD`, `OPTIONS`（其他返 `405` + `Allow: GET, HEAD, OPTIONS`） | **绕过裸 503**：未就绪/停机排空返 `503 {"status":"unavailable"}` | **无限流**（避免监控误封） | 任意状态码（`200` / `503` / `OPTIONS 204` / `405`）均带 `Access-Control-Allow-Origin: *` 与 `Cache-Control: no-store`；`200` 返 `{"status":"ok"}`；`HEAD` 不写 body 但设 `Content-Type: application/json; charset=utf-8` 与 `Content-Length` |
| `/api/bootstrap` | `GET`, `HEAD`, `OPTIONS`（其他返 `405` + `Allow: GET, HEAD, OPTIONS`） | 返 `503` 且**必须带** `ACA-Origin: *` + `Cache-Control: no-store` | 宽松只读 `HttpRateLimiter`（超限 `429` + `Retry-After: 5` + `ACA-Origin: *`） | `200` 返 `application/json; charset=utf-8` + `ACA-Origin: *` + `Cache-Control: no-store`；响应 JSON：`{"schemaVersion":1,"serverVersion":"...","latestConfigVersion":"...","serverTimestamp":123,"configHashes":{"D0000000":"<64位小写hex>"}}`（`configHashes` 键按字典序输出确保确定性；`serverTimestamp` 取 `timeProvider.GetUtcNow().ToUnixTimeSeconds()`） |
| `/api/config/{ver}.bin` | `GET`, `HEAD`, `OPTIONS`（其他返 `405` + `Allow: GET, HEAD, OPTIONS`） | 返 `503` 且**必须带** `ACA-Origin: *` + `Cache-Control: no-store` | 宽松只读 `HttpRateLimiter`（超限 `429` + `Retry-After: 5` + `ACA-Origin: *`） | ① 严格解析路径：`rawPath.StartsWith("/api/config/", Ordinal) && rawPath.EndsWith(".bin", Ordinal)`，截取 `{ver}` 要求无 `/`、`\`、`..` 且匹配 `^[A-Za-z]\d{7}$`，否则 `404`；查 `getEncodedGameConfig(ver)` 不存在返 `404`（带 `ACA-Origin: *` + `no-store`）；<br>② 缓存头：读取查询参数 `?h=`，仅当 `h.Length >= 8`、全为十六进制且 `entry.Sha256Hex.StartsWith(h, StringComparison.OrdinalIgnoreCase)` 时设 `Cache-Control: public, max-age=31536000, immutable`；否则设 `Cache-Control: public, max-age=60, must-revalidate`；<br>③ 公共响应头：`Access-Control-Allow-Origin: *`、`Access-Control-Expose-Headers: ETag`、`ETag: W/"<sha256>"`、`Vary: Accept-Encoding`；<br>④ 条件请求：`If-None-Match` 按 RFC 9110 弱比较（支持 `*`、逗号分隔多值、剥离双方 `W/` 前缀并比对引号内 opaque-tag），命中返 `304 Not Modified`（保留 `ETag`、`Cache-Control`、`Vary`、`ACA-Origin: *`、`Access-Control-Expose-Headers: ETag`，零 body）；<br>⑤ 压缩协商：解析 `Accept-Encoding` 确认存在 `gzip` 且其 `q` 值**不为 `0`**（正确排除 `gzip;q=0` / `gzip;q=0.0` / `gzip;q=0.000`），命中则输出 `entry.GzipBytes` + `Content-Encoding: gzip`，否则输出 `entry.RawBytes`；始终设置 `Content-Type: application/octet-stream` 与精确 `Content-Length`；`HEAD` 不写 body |

> [!TIP]
> **为什么只读端点不设 `Vary: Origin`**：Cloudflare 标准计划不会按 `Vary: Origin` 拆分边缘缓存。`/api/config/{ver}.bin` 是无敏感信息、不带 Cookie 的公开静态资产，配合 `Access-Control-Allow-Origin: *` 与 `?h=<hash前12位>` 可安全享受 Cloudflare 全球单份 `immutable` 边缘缓存。

### 3.5 `NetEndpointExtensions.cs` 与 `Program.cs` 精确路由分流

在 [NetEndpointExtensions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetEndpointExtensions.cs#L8-L45) 中调整分支顺序（新增可选参数 `HttpBootstrapAndConfigService? httpBootstrapAndConfigService = null`，兼容所有既有调用方）：

```csharp
app.Run(async context => {
    var pathValue = context.Request.Path.Value;

    // 1. /healthz 始终绕过裸 503 门控，确保就绪 200 与未就绪/停机 503 均携带 CORS 与 JSON。
    if ((httpBootstrapAndConfigService is not null) &&
        string.Equals(pathValue, HttpBootstrapAndConfigOptions.HealthzEndpointPath, StringComparison.Ordinal)
    ) {
        await httpBootstrapAndConfigService.handleHealthzAsync(context, netService.isAcceptingConnections);
        return;
    }

    // 2. /api/bootstrap 与 /api/config/{ver}.bin：未就绪时由服务返回带 CORS + no-store 的 503。
    if ((httpBootstrapAndConfigService is not null) &&
        httpBootstrapAndConfigService.canHandlePath(pathValue)
    ) {
        await httpBootstrapAndConfigService.handleHttpRequestAsync(context, netService.isAcceptingConnections);
        return;
    }

    // 3. 保留既有全局 503 门控、/api/client-error、/ WS 升级与其他路径 404 契约。
    if (!netService.isAcceptingConnections) {
        context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        return;
    }
    ...
});
```

- 在 [Program.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Program.cs#L70-L89) 的 `builder.Host.ConfigureServices` 中注册 `HttpBootstrapAndConfigOptions` 与 `HttpBootstrapAndConfigService` 单例，并在 `mapWebSocketEndpoint(...)` 传入。
- **`ClientErrorReportService.cs` 最小改动**：将其内部 `TokenBucket` / `_ipBuckets` / `_ipLru` 替换为 `HttpRateLimiter`，将其内部 `buildAllowedOrigins` / `tryValidateOriginHeader` / `formatCanonicalOrigin` 替换为 `HttpOriginPolicy`，对外行为零变化。

---

## 4. 改造项 2（Externals 与单测夹具单一真源收口）

### 4.1 `TinyWarsExternals/utils/ConfigGenerator` 停写客户端目录

- [ConfigGenerator/index.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ConfigGenerator/index.ts#L265)：删除 `fs.copyFileSync(tempDataFullName, \`../../../TinyWarsClientInVite/src/assets/resource/config/${newFilename}.bin\`);`（或注释标注已迁至服务端 HTTP 交付，保留 L269 写入 `../../../TinyWarsGameServerCs/Resource/GameConfiguration/${newFilename}.bin`）。
- [ConfigGenerator/index.js](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ConfigGenerator/index.js#L265)：**必须同步**删除对应 `fs_1.default.copyFileSync(...)` 行（`publish.bat` 直接运行 `node index.js`，不编译 `index.ts`）。

### 4.2 删除客户端静态配置目录

- 删除 `TinyWarsClientInVite/src/assets/resource/config/` 下全部 7 份 `FullConfig*.bin`（`A0000000`、`B0000000`–`B0000003`、`C0000000`、`D0000000`）并移除空目录。

### 4.3 新建 `tests/helpers/load-game-config.mjs` 与迁移 19 份业务单测

新建 `TinyWarsClientInVite/tests/helpers/load-game-config.mjs`（风格对齐 [tests/helpers/load-common-text.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/helpers/load-common-text.mjs)）：

```js
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const _defaultConfigDir = fileURLToPath(
    new URL("../../../TinyWarsGameServerCs/Resource/GameConfiguration", import.meta.url),
);

export function getGameConfigDir() {
    const override = process.env.TW_GAME_CONFIG_DIR?.trim();
    return override ? path.resolve(override) : _defaultConfigDir;
}

export function getGameConfigFilePath(versionOrFilename) {
    const filename = versionOrFilename.endsWith(".bin")
        ? versionOrFilename
        : `FullConfig${versionOrFilename}.bin`;
    return path.join(getGameConfigDir(), filename);
}

export function readGameConfigBytes(versionOrFilename) {
    const filePath = getGameConfigFilePath(versionOrFilename);
    if (!existsSync(filePath)) {
        throw new Error(
            `Game config fixture not found: ${filePath}. Ensure sibling repo TinyWarsGameServerCs is present or set TW_GAME_CONFIG_DIR.`,
        );
    }
    return readFileSync(filePath);
}
```

**精确待迁移的 19 份客户端业务单测清单**（全部从 `readFileSync(new URL('../src/assets/resource/config/...', import.meta.url))` 改为 `readGameConfigBytes(...)`）：

1. `tests/co-power-energy.test.mjs`
2. `tests/co-skill-attack-range.test.mjs`
3. `tests/co-skill-boarding.test.mjs`
4. `tests/co-skill-boarding-cost.test.mjs`
5. `tests/co-skill-fuel-consumption.test.mjs`
6. `tests/co-skill-periodic-self-fuel.test.mjs`
7. `tests/co-skill-periodic-self-hp.test.mjs`
8. `tests/co-skill-periodic-self-primary-ammo.test.mjs`
9. `tests/co-skill-reborn-when-deleted.test.mjs`
10. `tests/co-skill-repair-costs.test.mjs`
11. `tests/co-skill-self-action-state.test.mjs`
12. `tests/co-skill-self-co-onboard.test.mjs`
13. `tests/co-skill-targets.test.mjs`
14. `tests/co-skill-unit-co-onboard-after-battle.test.mjs`
15. `tests/co-skill-unit-promotion-after-battle.test.mjs`
16. `tests/roguelike-map-validation.test.mjs`
17. `tests/roguelike-score-and-bonus.test.mjs`
18. `tests/single-player-dual-wars.test.mjs`
19. `tests/talent-draw-in-battle.test.mjs`

### 4.4 管道规则文档同步更新点（实施阶段一并更新）

- [TinyWarsClientInVite/AGENTS.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/AGENTS.md#L12)：将 `src/assets/resource/config/*.bin` 从“Never hand-edit generated outputs”中替换为说明其已迁至服务端唯一真源（`../TinyWarsGameServerCs/Resource/GameConfiguration/*.bin`，经 HTTP `/api/config/{ver}.bin` 交付）。
- [tinywars-proto-config-pipeline/SKILL.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/.agents/skills/tinywars-proto-config-pipeline/SKILL.md#L31)：更新 `ConfigGenerator` 的 `Outputs` 说明为仅输出至 `TinyWarsGameServerCs/Resource/GameConfiguration/FullConfig*.bin`，并注明客户端单测通过 `tests/helpers/load-game-config.mjs`（支持 `TW_GAME_CONFIG_DIR`）读取。

---

## 5. 改造项 3（客户端 Core）：共享 HTTP URL 推导、IDB `v10` 增量升级、`GameConfigs_Provider` 分层缓存与 `AppCore` 启动预热

### 5.1 [src/urls/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/urls/Utils.ts) 与 [src/appSessions/ClientErrorReporter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/ClientErrorReporter.ts#L106-L138)

在 `src/urls/Utils.ts` 新增共享纯函数：

```ts
export function deriveServerHttpUrl(
    serverUrl : string | null | undefined,
    pathname  : string,
    query?    : Readonly<Record<string, string | number | null | undefined>>,
): string | null {
    if (typeof serverUrl !== "string") {
        return null;
    }
    const trimmed = serverUrl.trim();
    if (trimmed.length === 0) {
        return null;
    }

    let parsed: URL;
    try {
        parsed = new URL(trimmed);
    } catch {
        return null;
    }

    let targetProtocol: string;
    if ((parsed.protocol === "wss:") || (parsed.protocol === "https:")) {
        targetProtocol = "https:";
    } else if ((parsed.protocol === "ws:") || (parsed.protocol === "http:")) {
        targetProtocol = "http:";
    } else {
        return null;
    }

    if (!parsed.host) {
        return null;
    }

    const basePath       = parsed.pathname.replace(/\/+$/, "");
    const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
    const url            = new URL(`${targetProtocol}//${parsed.host}${basePath}${normalizedPath}`);
    if (query != null) {
        for (const [key, value] of Object.entries(query)) {
            if ((value === null) || (value === undefined)) {
                continue;
            }
            const stringValue = String(value);
            if (stringValue.length > 0) {
                url.searchParams.set(key, stringValue);
            }
        }
    }
    return url.toString();
}
```

- [ClientErrorReporter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/ClientErrorReporter.ts#L106-L138)：将 `deriveEndpointUrl(serverUrl)` 改为 `return Urls_Utils.deriveServerHttpUrl(serverUrl, ENDPOINT_PATH);`（函数体内惰性引用 `Urls_Utils`，零 TDZ；若极简测试 stub 缺失 `Urls_Utils` 可按常规模块依赖在测试 stub 补齐）。

### 5.2 [src/helpers/AssetLoader.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/AssetLoader.ts#L3-L9)

```ts
const _modules = import.meta.glob<{ default: string }>(
    [
        "../assets/**/*.*",
        "!../assets/resource/config/*.bin",
    ],
    {
        query : "?url",
        eager : true,
    },
);
```

- 保留 `AllSkins.json` 等其余资产行为 100% 不变（`AllSkins.json` 留待 `0E-4c` 拆离）。
- 即便将来有人误往 `src/assets/resource/config/` 放 `.bin`，负向 glob 仍能阻断其进入 `dist/`（同时配合 §6.2 的防回退守卫）。

### 5.3 [src/localData/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Utils.ts#L15-L17) 与 [src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L497-L525)

- `LocalData_Utils.getNewDatabaseVersion()`：`9` → `10`。
- `LocalData_Storage` 新增类型与 `StoreGameConfig`（复用既有 `Helpers_Gzip.compress` / `decompress`，即 `pako` deflate/inflate 原始压缩格式，与同文件其余 19 张表一致；注意**不同于** HTTP 层的 `Content-Encoding: gzip`）：

```ts
export interface CachedGameConfigData {
    readonly sha256   : string;
    readonly rawBytes : Uint8Array;
}

export interface EncodedCachedGameConfigData {
    readonly sha256          : string;
    readonly compressedBytes : Uint8Array;
}

export const StoreGameConfig = new LocalData_IndexedDbAccessor.Store1<string, CachedGameConfigData, EncodedCachedGameConfigData>({
    storeName : "GameConfig",
    encode    : data => ({
        sha256          : data.sha256,
        compressedBytes : Helpers_Gzip.compress(data.rawBytes),
    }),
    decode : encoded => {
        if (
            (encoded == null)
            || (typeof encoded !== "object")
            || (typeof encoded.sha256 !== "string")
            || (!(encoded.compressedBytes instanceof Uint8Array))
        ) {
            throw new Error("Invalid cached GameConfig record.");
        }
        return {
            sha256   : encoded.sha256,
            rawBytes : Helpers_Gzip.decompress(encoded.compressedBytes),
        };
    },
});
```

- 将 `StoreGameConfig` 追加至 `STORAGE_SCHEMA.stores` 末尾（`migrations: []`）。依赖 `0D-5b1` 的 `applySchemaUpgrade`，既有 19 张表数据 100% 无损保留。

### 5.4 [src/gameConfigs/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameConfigs/Provider.ts)

#### 5.4.1 新增导出接口与运行时适配器

```ts
export interface HttpBootstrapInfo {
    readonly schemaVersion       : number;
    readonly serverVersion       : string;
    readonly latestConfigVersion : string;
    readonly serverTimestamp     : number;
    readonly configHashes        : Readonly<Record<string, string>>;
}

export interface GameConfigsRuntimeAdapter {
    readonly getServerUrl      : () => string | null | undefined;
    readonly fetch             : (url: string, init?: RequestInit) => Promise<Response>;
    readonly readLocalConfig   : (version: string) => Promise<LocalData_Storage.CachedGameConfigData | null>;
    readonly writeLocalConfig  : (version: string, data: LocalData_Storage.CachedGameConfigData) => Promise<void>;
    readonly updateServerClock : (timestamp: number) => void;
    readonly getLatestViaWs    : () => ReturnType<typeof GameConfigs_Gateway.reqCommonLatestConfigVersion>;
}
```

- 导出：`fetchHttpBootstrap(options?: { readonly timeoutMs?: number }): Promise<HttpBootstrapInfo | null>`、`getCachedConfigHash(version: string): string | null`、`setRuntimeAdapterForTest(adapter: Partial<GameConfigsRuntimeAdapter> | null): void`、`resetForTest(): void`。
- 常量：`BOOTSTRAP_TIMEOUT_MS = 5_000`、`CONFIG_FETCH_TIMEOUT_MS = 10_000`、`HASH_QUERY_PREFIX_LENGTH = 12`。

#### 5.4.2 内部状态与 `WeakMap` 绑定 `sha256`

```ts
const _configHashes            = new Map<string, string>();
const _configSha256ByInstance  = new WeakMap<GameConfigs_GameConfig.GameConfig, string>();
let _bootstrapInfo             : HttpBootstrapInfo | null = null;
let _bootstrapInFlight         : Promise<HttpBootstrapInfo | null> | null = null;
let _bootstrapGeneration       = 0;
```

- **为什么用 `WeakMap`**：不修改 `GameConfigs_GameConfig.GameConfig` 构造函数签名，零侵入既有 19 份单测及业务代码；同时 `isLocalFresh(localConfig, expectedHash)` 能精确读取该内存/IDB 解码实例对应的 `sha256`。

#### 5.4.3 `fetchHttpBootstrap()` 契约

1. **单飞复用**：若 `_bootstrapInFlight != null` 直接返回该 Promise。
2. 构造 URL：`Urls_Utils.deriveServerHttpUrl(_runtimeAdapter.getServerUrl(), "/api/bootstrap")`，为空则返回 `null`。
3. 发起 `_runtimeAdapter.fetch(url, { method: "GET", credentials: "omit", signal: controller.signal })`（`AbortController` 兜底 `5s` 超时，兼容无 `AbortController` 的极简 VM 环境）。
4. 校验 `response.ok === true` 与 JSON schema（`schemaVersion === 1`、`latestConfigVersion` 非空字符串、`serverTimestamp` 有限正整数、`configHashes` 为普通对象且键值为字符串），非法则 `Logger.warn` 并返回 `null`。
5. 若 `generation === _bootstrapGeneration`：
   - 更新 `_bootstrapInfo`（深冻结 `configHashes`）与 `_configHashes`；
   - 调用 `setLatestConfigVersion(info.latestConfigVersion)`；
   - 调用 `_runtimeAdapter.updateServerClock(info.serverTimestamp)`（默认 `Timer_TimerModel.checkAndUpdateServerTimestamp(timestamp)`）。
6. 任何异常仅 `Logger.warn` 并返回 `null`，绝不 throw、绝不弹 Toast。

#### 5.4.4 `GameConfigResource` 升级为 `createLayeredReadResource`

```ts
const _gameConfigController = AuxiliaryTypes_ReadResource.createLayeredReadResource<
    string,
    GameConfigs_GameConfig.GameConfig,
    string | null,
    string
>({
    accessor                   : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<string, GameConfigs_GameConfig.GameConfig>({
        fetchData : async (version: string) => {
            // 1. 组装 URL：若有 expectedHash 则附 ?h=<sha256前12位>（穿透并触发 immutable 缓存），否则无参兜底
            // 2. fetch(..., { method: "GET", credentials: "omit", signal })
            // 3. response.ok === false -> return { ok: false, reason: "network" }（非 2xx 不污染 IDB）
            // 4. const rawBytes = new Uint8Array(await response.arrayBuffer())
            // 5. const rawConfig = FullConfig.decode(rawBytes)（先解码验证合法性，抛错直接 reject，绝不写坏数据）
            // 6. 从响应头 ETag 提取 sha256（剥离 W/"..." 或 "..."），回退 expectedHash ?? ""
            // 7. 构造 GameConfig，写入 _configSha256ByInstance.set(config, sha256)
            // 8. 若 sha256 非空，异步 writeLocalConfig(version, { sha256, rawBytes })（吞错仅 warn）
            // 9. 返回 { ok: true, data: config }
        },
    }),
    hydrateStaleLocal          : false,
    returnNullOnMissingVersion : false,
    getVersion                 : async (version: string) => {
        if (_bootstrapInFlight != null) {
            await _bootstrapInFlight;
        }
        return _configHashes.get(version) ?? null;
    },
    readLocal : async (version: string) => {
        const cached = await _runtimeAdapter.readLocalConfig(version);
        if (cached == null) {
            return null;
        }
        const rawConfig = FullConfig.decode(cached.rawBytes);
        const config    = new GameConfigs_GameConfig.GameConfig(version, rawConfig);
        _configSha256ByInstance.set(config, cached.sha256);
        return config;
    },
    isLocalFresh : (localConfig: GameConfigs_GameConfig.GameConfig, expectedHash: string | null) => {
        if ((expectedHash == null) || (expectedHash.length === 0)) {
            return true;
        }
        return _configSha256ByInstance.get(localConfig) === expectedHash;
    },
    writeLocal : async () => {
        // 已在 accessor.fetchData 拿到 rawBytes + sha256 后直写，避免二次 encode 或重复持字节引用。
    },
});
```

> [!WARNING]
> **必须核查 `writeLocal` 空实现与 `setData` 行为**：在 `GameConfigs_Provider` 的公开 API 中，外部不存在 `setData` 写配置的需求，所有写盘均发生在 `accessor.fetchData` 校验 `FullConfig.decode(rawBytes)` 通过之后（且必须在写盘前确认 `rawBytes` 与 `ETag`/`expectedHash` 对应）。同时**严禁**对 `GameConfigResource` 新增 `DomainReadModelRegistry` 注册——继续复用既有 2 条注册（`LatestVersionResource`、`GameConfigResource`），严格保持全仓 **`84` 项**！

- **`resetForTest()` 与登出语义**：
  - `GameConfigs_Provider.resetForTest()`：递增 `_bootstrapGeneration`、清空 `_bootstrapInfo` / `_bootstrapInFlight` / `_configHashes`、重置 `_runtimeAdapter = _defaultRuntimeAdapter`、清理两个 controller 的 pending 与内存缓存。
  - 现有 `onResetForTest`（在 `DomainReadModelRegistry.resetAllForTest()` 触发）同步清空 `_bootstrapInfo` / `_bootstrapInFlight` / `_configHashes` 并递增 `_bootstrapGeneration`（无需新增注册项）。
  - 登出（`scope: "public"`）：保留内存中的公开配置缓存与 `_configHashes`，仅中止在途请求（符合既有行为）。

### 5.5 [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)

1. `AppCoreBootstrapOptions`（L92）新增可选字段：
   ```ts
   /**
    * 为 true 时在 bootstrap 期与 LocalData_Storage.init() 并行非阻塞预热 GET /api/bootstrap 及最新配置。
    * 默认为 true。
    */
   prefetchHttpBootstrap? : boolean;
   ```
2. 新增模块私有变量 `let _bootstrapGeneration = 0;`。
3. 在 `bootstrap()` 中：
   - 紧随 `Networks_Manager.checkAndOverrideGameVersion()`（L211）之后：
     ```ts
     const bootstrapGeneration = ++_bootstrapGeneration;
     const httpBootstrapPromise = (options.prefetchHttpBootstrap !== false)
         ? GameConfigs_Provider.fetchHttpBootstrap()
         : null;
     ```
   - 在 `await Promise.all([LocalData_Storage.init(), LocalData_DeprecatedStorage.init()])`（L221–L224）完成之后、不阻塞 `gotoLogin()`：
     ```ts
     if (httpBootstrapPromise != null) {
         void httpBootstrapPromise.then(info => {
             if ((bootstrapGeneration === _bootstrapGeneration) && (info?.latestConfigVersion)) {
                 GameConfigs_Provider.GameConfigResource.ensureLoaded(info.latestConfigVersion);
             }
         });
     }
     ```
4. 在 `resetForTest()`（L340–L417）中：递增 `++_bootstrapGeneration;` 并调用 `GameConfigs_Provider.resetForTest?.();`（可选链兼容 `tests/app-core-bootstrap.test.mjs` 中的极简 mock）。

---

## 6. 测试矩阵、防回退守卫与常见踩坑清单

### 6.1 服务端与客户端测试矩阵

| 仓库 | 测试文件 | 类型 | 核心覆盖要点 |
| :--- | :--- | :-: | :--- |
| Server | `Twgs.MainServer.Tests/HttpBootstrapAndConfigTests.cs` | **新建** | ① `/healthz`：`200 {"status":"ok"}`、`503 {"status":"unavailable"}`（均含 `ACA-Origin: *` 与 `no-store`）、`HEAD` 空体保留 `Content-Length`、`OPTIONS 204`、`POST 405`；<br>② `/api/bootstrap`：`200` 完整 5 字段（`schemaVersion: 1`、`configHashes` 字典序）、`no-store`、`ACA-Origin: *`、未就绪 `503` 带 CORS、`OPTIONS 204`、`429` 限流；<br>③ `/api/config/{ver}.bin`：`Accept-Encoding: gzip` 返 gzip + `Content-Encoding: gzip` + `Vary: Accept-Encoding`、`gzip;q=0` / `identity` 返原始字节、`ETag` 强弱比较命中返 `304`、`?h=<matchingPrefix>=8+` 返 `immutable`、缺失/短于 8 位/不匹配 `?h=` 返 `max-age=60, must-revalidate`、跨前缀版本与 `../` 路径穿越返 `404`、`HEAD` 空体、超限 `429`、`Access-Control-Expose-Headers: ETag`；<br>④ 共享 `HttpOriginPolicy` & `HttpRateLimiter` 与既有 `ClientErrorReportTests` 回归 |
| Server | [Twgs.MainServer.Tests/NetEndpointAndStartupTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/NetEndpointAndStartupTests.cs) | 适配 | L58 原 `/healthz -> 404` 更新为就绪 `200`（以及未就绪 `503` 带 CORS + `no-store`）；其余 `/other -> 404`、`/` `400/503`、`Server` 头省略断言保持不变 |
| Server | [Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/TestInfrastructure/KestrelTestServer.cs) | 扩展 | 支持可选注入 `enableBootstrapAndConfigEndpoints`、`bootstrapAndConfigOptions`、`gameConfigDeliverySnapshot` 与 `timeProvider` |
| Client | `tests/http-bootstrap-and-config.test.mjs` | **新建** | ① `Urls_Utils.deriveServerHttpUrl`（`ws`/`wss`/`http`/`https`、basePath、query 参数过滤、非法输入 `null`）；<br>② `ClientErrorReporter.deriveEndpointUrl` 委托回归；<br>③ `LocalData_Storage.StoreGameConfig` encode/decode、损坏结构抛错触发驱逐与 `getNewDatabaseVersion() === 10`；<br>④ `fetchHttpBootstrap()` 单飞去重、5s 超时、非法 schema/503/断网返回 `null`、成功填充 `latestConfigVersion`/`configHashes`/初校时钟；<br>⑤ `GameConfigResource` 分层缓存：冷启拉取 `?h=` + 解码校验成功写 IDB、热启哈希命中零请求、哈希变更击穿旧 IDB 并覆盖、服务端返回坏字节绝不写 IDB、bootstrap 失败离线复用本地 IDB 与无参 URL 兜底、ABA 并发与 `resetForTest()` |
| Client | 19 份业务单测（§4.3） | 迁移 | 统一改调 `tests/helpers/load-game-config.mjs` 的 `readGameConfigBytes(...)`（覆盖默认跨仓路径与 `TW_GAME_CONFIG_DIR`） |
| Client | [tests/domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs#L320-L430) | 适配 | 将 `GameConfigResource` 测试的 mock 从 `AssetLoader.fetchBinary` 改为 HTTP `fetch` adapter（继续验证 happy path、中断丢弃晚到结果、rejection 记录 error、ABA 并发竞争、登出保留公开数据与 `resetAllForTest`） |
| Client | [tests/domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L60-L72) | 适配 | 更新 `GameConfigResource` 强制拉取 mock（走 HTTP `fetch` 而非 `meta.glob` 中的 `.bin`）；断言注册表仍精确 **`84` 项** |
| Client | [tests/infra-batch1.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-batch1.test.mjs#L384-L450) | 适配 | 将 `AssetLoader` 单元测试中的合成 `.bin` 示例调整为验证“负向 glob 排除 `../assets/resource/config/*.bin`”与普通静态资源（如 `.m4a`/`.png`）正常解析 |
| Client | [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs) | 适配 + 扩展 | 为 `createIsolatedAppCore` 补齐 `GameConfigs_Provider.fetchHttpBootstrap` / `resetForTest` / `GameConfigResource.ensureLoaded` stub；新增断言：`prefetchHttpBootstrap` 默认并行非阻塞发起、IDB 就绪后预热最新配置、`prefetchHttpBootstrap: false` 跳过、bootstrap 失败不阻断 `gotoLogin()` |
| Client | [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | **新增守卫** | ① 断言 `src/assets/resource/config` 不存在任何 `.bin` 文件；② AST/扫描守卫禁止 `src/` 重新出现 `resource/config/FullConfig` 字符串引用 |

### 6.2 `dist/` 物理产物校验断言

在 `npm run build` 完成后，一次性运行 Node 校验（不落盘仓库内临时文件）：
1. `dist/` 目录树下 **零** `FullConfig*.bin` 文件；
2. `dist/assets/core-*.js` 中 **零** `FullConfig.*\.bin` 字面量残留。

### 6.3 常见踩坑清单（8 条）

1. **IDB `v9 → v10` 多标签升级**：旧标签页仍开着时会触发 `onversionchange` / `blocked`（已由 `0D-5b1` 处理），切勿修改 `migrations` 为清空旧表，必须保持 `migrations: []` 无损追加 `StoreGameConfig`。
2. **`createLayeredReadResource` 默认 `returnNullOnMissingVersion: true`**：必须显式传 **`returnNullOnMissingVersion: false`** 与 **`hydrateStaleLocal: false`**；否则当 `/api/bootstrap` 失败（`getVersion` 返 `null`）时，`GameConfigResource.load(ver)` 会直接短路返回 `null`，彻底丧失离线 IDB / 无参 HTTP 兜底能力。
3. **`WeakMap` 绑定 `sha256`**：`readLocal` 与 `accessor.fetchData` 都必须先执行 `_configSha256ByInstance.set(config, sha256)`，避免同版本哈希匹配失效或误触发冗余重拉。
4. **`ETag` 强弱比较与 Cloudflare 代理**：Cloudflare 在动态 gzip 时可能把强 ETag 自动降级为弱 ETag（`W/"..."`）。服务端同时输出并弱比较 `W/"<sha256>"`；客户端剥离 `W/"..."` 时需兼容强弱两种格式（`/^(?:W\/)?"([^"]+)"$/i`）。
5. **`Accept-Encoding` 权重解析陷阱**：不能简单用 `.Contains("gzip")`——`gzip;q=0`、`gzip;q=0.0` 或 `x-gzip` 需精确区分，仅当存在 `gzip`（或非零权重 `*`）且 `q > 0` 时返回 `GzipBytes`。
6. **`503` 与 `429` 必须携带 `ACA-Origin: *`**：浏览器端若在 `503` / `429` 上漏了 CORS 头，JS 只能拿到笼统的 `TypeError: Failed to fetch`，无法区分限流/停机维护与断网。
7. **`ConfigGenerator` 双文件与 `publish.bat`**：`TinyWarsExternals/utils/ConfigGenerator/publish.bat` 直接运行 `node index.js`（不执行 `tsc`），必须同步更新 `index.ts` 与 `index.js`。
8. **HTTP `gzip` 与 IDB `deflate` 勿混淆**：HTTP 响应由浏览器自动解压为原始 protobuf 字节（`response.arrayBuffer()`）；而 `StoreGameConfig` 复用 `Helpers_Gzip.compress/decompress`（即 `pako` raw deflate/inflate），与 `Storage.ts` 其余 19 表格式完全统一。

---

## 7. 分阶段实施路线与真实 Chrome 4 场景 E2E 验收方案

### Phase 1：服务端（`TinyWarsGameServerCs`）
- 新建 `HttpOriginPolicy.cs`、`HttpRateLimiter.cs`、`HttpBootstrapAndConfigOptions.cs`、`HttpBootstrapAndConfigService.cs`；
- 改造 `GcManager.cs`（缓存 `EncodedGameConfigEntry`）、`ClientErrorReportService.cs`（复用共享设施）、`NetEndpointExtensions.cs`、`Program.cs`；
- 扩展 `KestrelTestServer.cs`，适配 `NetEndpointAndStartupTests.cs`，新建 `HttpBootstrapAndConfigTests.cs`；
- 验证：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` 与 `dotnet test Twgs.MainServer.Tests` 全绿。

### Phase 2：Externals 与客户端单测夹具收口
- 同步修改 `TinyWarsExternals/utils/ConfigGenerator/index.ts` 与 `index.js`（仅写服务端目录）；
- 删除 `TinyWarsClientInVite/src/assets/resource/config/` 及全部 7 份 `.bin`；
- 新建 `TinyWarsClientInVite/tests/helpers/load-game-config.mjs` 并迁移 §4.3 全部 19 份业务单测；
- 验证：定向复跑 19 份业务单测全绿。

### Phase 3：客户端 Core、新/改单测、守卫与构建校验
- 修改 `src/urls/Utils.ts`、`src/appSessions/ClientErrorReporter.ts`、`src/helpers/AssetLoader.ts`、`src/localData/Utils.ts`、`src/localData/Storage.ts`、`src/gameConfigs/Provider.ts`、`src/appSessions/AppCore.ts`；
- 新建 `tests/http-bootstrap-and-config.test.mjs`；适配 `domain-read-models-m3.test.mjs`、`domain-read-models-lifecycle.test.mjs`、`infra-batch1.test.mjs`、`app-core-bootstrap.test.mjs`；在 `tests/infra-egret-boundary.test.mjs` 新增零 `.bin` / 禁 `resource/config/FullConfig` 守卫；
- 验证：`npm run check`、`npm test`、`npm run build`、ESLint 校验本次改动文件，以及 §6.2 `dist/` 零 `FullConfig*.bin` 断言（同时确认 `DomainReadModelRegistry` = `84`、Push = `23/97`）。

### Phase 4：管道文档同步、本地 `Twgs.MainServer` + 真实 Chrome 4 场景 E2E 与验收回写
- 同步更新 `TinyWarsClientInVite/AGENTS.md`（L12）与 `.agents/skills/tinywars-proto-config-pipeline/SKILL.md`（L31）；
- 启动本地 `Twgs.MainServer`（含真实配置目录）及 `vite dev` / `vite preview`，通过 `chrome-devtools-local` MCP 执行 4 场景真机验收：
  1. **冷启（清 IDB）**：确认浏览器网络面板并行发出 `GET /api/bootstrap`（`200`、`no-store`、`ACA-Origin: *`）与 `GET /api/config/{ver}.bin?h=<12位>`（`200`、`content-encoding: gzip`、`etag`、`immutable`），成功写入 IndexedDB `v10` 的 `GameConfig` 表，并能正常进入一局游戏/地图预览加载配置；
  2. **刷新热启（保留 IDB）**：刷新页面后确认再次发出 `GET /api/bootstrap`，且 **`configHashes` 命中 IDB，网络面板零 `GET /api/config/*.bin` 请求**；
  3. **`/healthz` 与 CORS 头核验**：验证 `/healthz` 返回 `200 {"status":"ok"}`、`ACA-Origin: *`、`no-store`，并验证停机或未就绪探活 `503` 同样带 `ACA-Origin: *`；
  4. **降级容错**：通过拦截/屏蔽 `/api/bootstrap`（如 DevTools 阻止请求），刷新确认零弹窗错误、控制台仅 warn、`gotoLogin()` 不阻塞，登录与 WS `MsgCommonLatestConfigVersion` 链路正常工作；
- 将全部验证结果回写至下方 §8。

---

## 8. 验收结果记录（2026-12-30）

- **关联提交基线**：
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`5d6f50b5`（Phase 1：共享 `HttpOriginPolicy`/`HttpRateLimiter`、`GcManager` 预压缩/SHA-256/`ETag` 缓存、`/healthz` + `/api/bootstrap` + `/api/config/{ver}.bin` 与单测）
  - `TinyWarsExternals`（`refactor_for_ui`）：`e674708ce`（Phase 2：`ConfigGenerator/index.ts` 与 `index.js` 停写客户端目录）
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`b1e006dd`（Phase 2：删除 7 份客户端 `.bin` 并新增 `tests/helpers/load-game-config.mjs` 迁移单测）、`0bc459e9`（Phase 3：共享 `Urls_Utils.deriveServerHttpUrl`、负向 glob、IDB `v10` `StoreGameConfig`、`GameConfigs_Provider` 分层缓存、`AppCore` 并行预热、守卫与测试），以及本次 Phase 4（同步 `AGENTS.md` L12 与 `.agents/skills/tinywars-proto-config-pipeline/SKILL.md` L31/L73 + 本验收记录）。
- **服务端构建与测试（`TinyWarsGameServerCs`）**：
  - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`（`0` 警告，`0` 错误，`29.27s`）。
  - `dotnet test Twgs.MainServer.Tests --no-build --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`，**171 / 171** 通过（`0` 失败，`0` 跳过，`7s`）；注：首次与客户端 `npm run build` + `npm test` 并行高负载运行期间出现 4 条 36s Kestrel WS receive 超时，单独复跑即全绿。
  - 定向过滤 `HttpBootstrapAndConfig|NetEndpointAndStartup|ClientErrorReport`：**27 / 27** 通过（`0` 失败，`0` 跳过，`865ms`）。
- **Externals 变更与单一真源核验**：
  - `TinyWarsExternals/utils/ConfigGenerator/index.ts`（L265/L269）与 `index.js`（L255/L259）均已停止复制至 `TinyWarsClientInVite`，仅输出至 `TinyWarsGameServerCs/Resource/GameConfiguration/`。
  - `TinyWarsClientInVite/src/assets/resource/config` 不存在（`Test-Path` 返回 `False`）；服务端 `Resource/GameConfiguration/` 完整保留全部 7 份 `FullConfig*.bin`（`A0000000`、`B0000000`–`B0000003`、`C0000000`、`D0000000`）。
- **客户端类型检查 / 单测 / 构建 / `dist/` 校验（`TinyWarsClientInVite`）**：
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` 错误）。
  - `npx eslint src/urls/Utils.ts src/appSessions/ClientErrorReporter.ts src/helpers/AssetLoader.ts src/localData/Utils.ts src/localData/Storage.ts src/gameConfigs/Provider.ts src/appSessions/AppCore.ts src/timer/TimerModel.ts`：exit `0`（`0` 错误，`0` 警告）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`31.06s`）。
  - `npm test`：exit `0`，**994 / 994** 通过（`0` 失败，`0` 跳过，`175.35s`）；关键红线与守卫全部通过：`DomainReadModelRegistry` = **`84`**、客户端 Push 监听 = **`23` 文件 / `97` 条唯一消息**、`AppCore.bootstrap()` HTTP bootstrap 并行预热、全部 19 份迁移单测与零 `.bin` / 禁 `resource/config/FullConfig` 防回退守卫。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3232` modules，`8.10s`）；主要产物：`rolldown-runtime-XKyaHtl9.js` `726 B`、`index-DQKICpzp.js` `4,194 B`、`board-CrlOYtBc.js` `511,621 B`、`legacy-qIV6x8bp.js` `2,710,448 B`、`core-BcT4HojU.js` `4,964,489 B`、`AllSkins-BTNAzpvL.json` `1,777,549 B`。
  - `dist/` 物理产物检查：`totalBinFiles=0`、`coreFiles=core-BcT4HojU.js`、`coreFullConfigBinHits=0`。
- **真实 Chrome（`chrome-devtools-local` MCP）4 场景 E2E**（本地 `Twgs.MainServer` `DevelopmentA` `http://127.0.0.1:4000` + MySQL `3306`；隔离上下文标签页通过 `navigate_page.initScript` 仅在浏览器内存重定向 `ws_legacy.tinywars.online` 至 `127.0.0.1:4000`，零源码改动、零 Token 输出或落盘）：
  1. **冷启并行预热 + gzip/`ETag`/`immutable` + IDB `v10` 落库（`vite dev` `5175` & `vite preview` `4173`）**：
     - `vite dev`（`5175`）：`#outLoadingLayer` 移除；`GET /api/bootstrap` 返回 `200`（`access-control-allow-origin: *`、`cache-control: no-store`、`content-length: 207`、无 `server` 头，含 `schemaVersion: 1`、`serverVersion: "DevelopmentA"`、`latestConfigVersion: "A0000000"`、`serverTimestamp`、`configHashes.A0000000`）；`GET /api/config/A0000000.bin?h=7f152b6cda25` 返回 `200`（`content-encoding: gzip`、`content-length: 34205`、`vary: Accept-Encoding`、`etag: W/"7f152b6cda255b480b26041043044b127d4e3ea7b6f62f133008e75bfa7bb1e0"`、`cache-control: public, max-age=31536000, immutable`、`access-control-allow-origin: *`、`access-control-expose-headers: ETag`、无 `server` 头）。IndexedDB `NewTinyWarsDb_Legacy` 升级为 `v10`（`20` 张表，含 `GameConfig`），记录 `{ key: "A0000000", value: { sha256: "7f152b6c...bb1e0", compressedBytes: Uint8Array(33308) } }`；游客静默登录（`userId: 1000036`）进入 `Lobby`，`getLatestGameConfig()` 返回 `A0000000`（`tileCount: 47`、`unitCount: 26`），并实际进入 `Replay #1`（`route: { type: "ReplayWar", replayId: 1 }`，`configVersion: "A0000000"`，全程零额外 `/api/config/*` 请求、零控制台错误）。
     - `vite preview`（`4173`）：生产产物 `index-DQKICpzp.js` / `core-BcT4HojU.js` / `board-CrlOYtBc.js` / `legacy-qIV6x8bp.js` 正常加载；同样发出 `GET /api/bootstrap`（`200`，`no-store`，`ACA-Origin: *`）与 `GET /api/config/A0000000.bin?h=7f152b6cda25`（`200`，`gzip`，`ETag`，`immutable`，`ACA-Origin: *`，`Access-Control-Expose-Headers: ETag`，无 `server` 头），写入 IDB `v10` `GameConfig["A0000000"]`（`Uint8Array(33308)`），`0` 控制台错误。
  2. **刷新热启零 `/api/config/*.bin` 请求（`vite dev` `5175` & `vite preview` `4173`，均启用 `ignoreCache: true`）**：
     - `vite dev`（`5175`）：仅发出 `GET /api/bootstrap`（`200`），**`0`** 次 `/api/config/*` 请求，`getLatestGameConfig()` 直接命中 IDB 返回 `A0000000`（`tileCount: 47`、`unitCount: 26`），`0` 控制台错误。
     - `vite preview`（`4173`）：仅发出 `GET /api/bootstrap`（`200`），**`0`** 次 `/api/config/*` 请求，`#outLoadingLayer` 移除，`0` 控制台错误。
  3. **`/healthz` `200` / `503` CORS 与 `no-store`**：
     - 浏览器跨域实测（来自 `http://127.0.0.1:5175/`）：`GET /healthz` → `200 {"status":"ok"}`（`access-control-allow-origin: *`、`cache-control: no-store`、`content-length: 15`、无 `server` 头）；`HEAD /healthz` → `200` 空体（同头）；`OPTIONS /healthz` → `204`（`access-control-allow-origin: *`、`access-control-allow-methods: GET, HEAD, OPTIONS`、`access-control-allow-headers: If-None-Match`、`access-control-max-age: 86400`、`cache-control: no-store`、无 `server` 头）。
     - 停机 `503` 验证：因执行工具通道无法向交互式后台任务发送 raw `SIGINT` 触发优雅排空，`503` 由真实 Kestrel 环回集成测试 `HttpBootstrapAndConfigTests.Healthz_HandlesReadyUnreadyMethodsCorsAndNoRateLimit` 确定性覆盖通过（`503 {"status":"unavailable"}` + `ACA-Origin: *` + `no-store` + 无限流；所属过滤套件 `27 / 27` 通过）。
  4. **屏蔽 `/api/bootstrap` 静默降级至 WS 正常登录**：
     - `vite dev` 子场景 4a（保留 IDB）：控制台仅输出 warn `[GameConfigs_Provider] HTTP bootstrap failed; falling back to WebSocket: TypeError: Failed to fetch`，**`0`** 错误、无弹窗、`gotoLogin()` 不阻塞，WS 连接后经 `MsgCommonLatestConfigVersion` 获取 `A0000000` 并复用游客 Token 登录进入 `Lobby`，`getLatestGameConfig()` 命中本地 IDB（`0` `/api/config/*` 请求）。
     - `vite dev` 子场景 4b（删除 `NewTinyWarsDb_Legacy`、保留 `localStorage` 游客 Token）：同样仅 warn、`0` 错误、WS 获取 `A0000000` 并登录进入 `Lobby`；`getLatestGameConfig()` 降级为无参 `GET /api/config/A0000000.bin`（`200`、`cache-control: public, max-age=60, must-revalidate`、`content-encoding: gzip`、`etag: W/"7f152b6c...bb1e0"`、`access-control-allow-origin: *`、`access-control-expose-headers: ETag`、`vary: Accept-Encoding`）并重新落盘 IDB `v10`（`Uint8Array(33308)`）。
     - `vite preview`（`4173`）：同样仅输出降级 warn、`0` 错误、无弹窗、Login 界面正常渲染并建立 WS 连接。
- **清理确认**：
  - 已关闭临时隔离标签页 `49`、`50`（保留预存标签页 `4`）；已停止全部临时后台服务（`Twgs.MainServer` `4000`/`11111`/`30001`、`vite dev` `5175`、`vite preview` `4173`），并确认上述端口均已释放（预存 `3306`/`5173`/`5174`/`9222` 保持正常）。
  - 三仓无临时脚本、截图或多余未跟踪文件，根 `README.md` 未改动。
