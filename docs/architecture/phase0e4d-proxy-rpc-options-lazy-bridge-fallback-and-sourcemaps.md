# Phase 0E-4d：全量 Proxy RPC 选项透传、React-First 桥接懒回退、Hidden SourceMap 归档与 React 工具链 ADR 设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4d**（100% 单仓纯前端 `TinyWarsClientInVite`、**零** `TinyWarsGameServerCs` / **零** `TinyWarsExternals` / **零** `CommonProto.proto` / **零** `langTextGenerator` / **零** `.exml` / **零** `AllSkins.json` / **零** `default.res.json` / **零** `index.html` / **零** 三份 Barrel 改动 / **零** `MapPreviewBridge` & `BoardCameraBridge` 改动 / **零** `SpriteManifest` 改动）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-30 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2D / 3A / 4A / 5A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（Client `refactor_for_ui_2`：`8bc86dbe` + `912d2e3e` + `ddda5224` + `cc686087` + 本次 Phase 4 验收回写；Server `73a09d14` / Externals `4ec80997e` 零改动；详见 §8）。
>
> **前置基线**：`0A`～`0E-4c2`、`0D-1`～`0D-6c` 已全部完成（Client `refactor_for_ui_2` @ `7fc14a6b` / Server @ `73a09d14` / Externals @ `4ec80997e`）。
>
> **后续关联路线**：
> - **`0D-6d`（轻量跨仓零 Proto 联动，可与 React 首切片并行）**：`UserSettingsController`（前端 250ms `MsgUserSetSettings` patch 合并）+ 服务端 `NetRequestLimiter.cs` 适度放宽交互型设置/收藏/关系/搜人限流 + `StoreForUser.getUserIdsByFuzzyNickname*` 前缀索引优先 + `/api/bootstrap` 可选 `disabledReactSlices` 远程降级开关 + 非用户域表单校验拉齐与错误语义分类辅助。
> - **`npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react`**：启动 React-First 最小壳 + 登录/大厅/设置垂直切片迁移。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（4 项）

基于 `TinyWarsClientInVite` 当前源码实测（基线 `7fc14a6b`），在执行 `npm install react` 启动 React-First 最小壳与渐进切片迁移前，存在以下 4 项确定性工程与运行时缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **28 个服务端 Proxy/Gateway 中 280 个 `req*` 方法未透传 `RpcRequestOptions`，且缺少 AST 防回退守卫** | 全仓 28 个服务端 `*Proxy.ts` / `*Gateway.ts`（不含纯本地 `src/singlePlayerWars/LocalGateway.ts`）共 **302 个** `req*` 方法，仅 **22 个**支持尾部 `options?: Networks_Manager.RpcRequestOptions`（[LobbyBadgeGateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/model/LobbyBadgeGateway.ts) 1 个、[Users/Proxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Proxy.ts) 21 个），其余 **280 个**缺失透传；且全仓存在 **42 处**硬编码第 3 参数（如 `timeoutMs: 60_000` / `120_000` / `HEARTBEAT_TIMEOUT_MS` / `silentErrorToast: true`），[Users/Proxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Proxy.ts#L555) 与 [L606](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Proxy.ts#L606) 仍手写三元合并 | React 表单/列表页无法对创房、聊天、地图提交、邮件、搜索、战局命令等请求统一使用 `silentErrorToast: true`（行内红字不叠加全局 Toast）或 `signal: AbortSignal`（组件卸载/防抖切换取消在途 RPC）。 |
| 2 | **React-First 无预载 `legacy` 启动时，`AppUiBridge`（31 项）与 `WarUiBridge`（4 项）未迁移方法会静默落空** | [LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts#L9-L79) 仅在 `legacy` chunk 加载后安装 `baseHandler`；[AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts#L285-L317) 与 [WarUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/WarUiBridge.ts#L39-L44) 的默认处理器为空实现 | React-First 最小壳启动后若只 `patchHandler` 接管少量基础弹窗（Toast/Alert/Confirm/Error/Block），Core 触发的其余 25 项 `AppUiBridge`（如 `inputText`、`choose*`、`showUserInfo`、`showCoInfo`、`showMap`、`openRlw*`）和 4 项 `WarUiBridge`（回合横幅、占领进度、大小对话）会静默无响应，逼迫入口要么首日迁完 35 个原语、要么预下载整个 `legacy` chunk。 |
| 3 | **生产构建未产出 hidden sourcemap，发布脚本也未隔离归档 `*.map`** | [vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts#L31-L75) 未配置 `build.sourcemap`；[utils/publisher/index.js](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js#L58-L84) 直接整目录 `cpSync` 且无 `.map` 过滤与归档逻辑；[inlineConstantMaps.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/vite/inlineConstantMaps.ts#L663-L667) 返回 `{ code: result.code, map: null }` | `ClientErrorReporter` 已支持上报 `reactErrorBoundary` 压缩堆栈与 `clientVersion`，但线上缺少对应的 hidden `.js.map` 归档，难以精准反解压缩报错栈；若直接开启普通 sourcemap 又会向公网泄露源码。 |
| 4 | **`coBust` 91 份单帧 JSON、地图预览缩放/层级与 `src/react/**` 工具链双轨约定尚未正式落盘 ADR** | [default.res.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/assets/resource/default.res.json) 含 `coBust0000_json`～`coBust0090_json` 共 91 份单帧图集（仅 3 处旧代码调 `getCoBust()`）；[tsconfig.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/tsconfig.json#L17-L19) 关闭了 `noUnusedLocals`/`noUnusedParameters`；[tests/module-loader.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/module-loader.mjs#L1-L109) 为 Node VM loader（不支持 JSX/CSS/DOM 组件测） | 缺少明确书面契约可能导致后续 React 切片在资产引入、缩放按钮、覆盖层 z-index、TS 严格度或测试 runner 选型上反复返工。 |

### 1.2 已锁定决策表（2026-12-30，`1A / 2D / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：Proxy/Gateway `RpcRequestOptions` 透传范围** | **方案 A** | 全量补齐全部 **28 个**服务端 Proxy/Gateway 剩余 **280 个** `req*` 方法的可选尾部 `options?: Networks_Manager.RpcRequestOptions`（跳过纯本地 `src/singlePlayerWars/LocalGateway.ts`）；在 `Networks_Manager` 导出 `mergeRpcRequestOptions` 统一处理 42 处默认 3rd-arg；`Chat_Gateway.reqGetAllMessages` 单飞共享按调用方独立 `abort` 不连坐；新建零白名单 AST 守卫测试 `tests/proxy-rpc-options.test.mjs`。 |
| **决策 2：地图预览与棋盘缩放桥接** | **方案 D** | 不做屏幕 `+`/`-` 缩放按钮，保持现有滚轮 + 双指捏合 + 键盘 `+`/`-` 缩放；**`MapPreviewBridge`、`MapPreviewHost`、`BoardCameraBridge`、`BoardHost`、`UiZoomableComponent`、`UiZoomableMap` 本单零代码改动**；仅在 §6.1 ADR 记录 React 全屏地图预览覆盖层走 `#tw-modal-root`（`z-index: 30`）层级契约。 |
| **决策 3：React-First 入口与 `AppUiBridge` / `WarUiBridge` 懒回退** | **方案 A** | 在 `AppUiBridge` / `WarUiBridge` 导出只读 `getBaseHandlerToken()`；在 `UiBridges_LegacyRuntime` 新增 `installLazyBridgeFallback()`（与 `isLazyBridgeFallbackInstalled()`）覆盖全部 **31 项 `AppUiBridge` + 4 项 `WarUiBridge`**（含只读/关闭零下载、Block 自动重同步、chunk 失败防挂起/防阻塞战局队列、防递归 token 检查与安全卸载）；锁定 React-First“先 `patchHandler` + `installLazyBridgeFallback()` 再 `AppCore.bootstrap()`”启动时序契约，不引入隐藏 Toast 缓冲队列。 |
| **决策 4：Hidden SourceMap 与发布隔离归档** | **方案 A** | `vite.config.ts` 开启 `build.sourcemap = "hidden"`（实施时检查 `inlineConstantMaps.ts` 在 Vite 8 / Rolldown 下是否触发 sourcemap 警告，必要时补零依赖行保留 V3 map）；`utils/publisher/index.js` 在 `copyDistToRelease` 过滤剔除 `*.map` 不进公网 `releasePath`，并新增 `archiveSourceMaps` 按 `clientVersion` 自动归档到 `<releaseDir>.sourcemaps/<clientVersion>/`（**100% 零改动 `TinyWarsExternals` / `PublishConfig`**）。 |
| **决策 5：`coBust` 策略、工具链约定与本次交付边界** | **方案 A** | `coBust`（91 份单帧 JSON）本单仅落盘 ADR，留待首个展示 CO 立绘的 React 切片按真实布局决定继续走 `SpriteManifest` 或补 `.webp` 直出 helper；§6 锁定视觉资产分流、React `tsconfig`/ESLint 严格度、Vite 8 `vendor-react` 分包与 Node VM + Vitest 双轨测试约定；**本轮仅落盘本施工文档，不改源码**。 |

### 1.3 明确非目标与红线

- **零** `TinyWarsGameServerCs`、`TinyWarsExternals`（含 `PublishConfig`）、`CommonProto.proto`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json`、`.exml`、`AllSkins.json`、`default.res.json`、`index.html`、`package.json`、`tsconfig.json`、`eslint.config.ts` 改动。
- **零三份 Barrel 改动**（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts` 导出清单与顺序完全不变）。
- **零缩放桥接与视图改动**（不动 `MapPreviewBridge.ts`、`MapPreviewHost.ts`、`BoardCameraBridge.ts`、`BoardHost.ts`、`UiZoomableComponent.ts`、`UiZoomableMap.ts`、`IUiZoomableComponent.ts`、`IUiZoomableMap.ts`）。
- **零 `VisualAssets_SpriteManifest` / `Helpers_ImageSource` 改动**（`coBust` 仅落盘 ADR）；**零 `src/singlePlayerWars/LocalGateway.ts` 改动**。
- **不给 `AppUiBridge` 增加有状态早期 Toast/Error 缓冲队列**。
- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm 包，不新增 `src/react/**`。
- **严格保持** `AppSessions_DomainReadModelRegistry` 注册总数 = **`84` 项**、`KnownPanelOpenDataMap` = **`134` 项**、客户端 Push 监听器 = **`23` 文件 / `97` 条唯一消息**、`CommonBlockPanel` AST 白名单 = **`8` 文件**、`LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` AST 引用。
- **不修改**根 `README.md`；**保留**仓内既有未暂存改动（实施前先检查 `git status --short`，如 `src/networks/Manager.ts` 有无关改动需先核实并保留）；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件精确审计表、Tri-barrel/TDZ 核验与架构/时序图

### 2.1 受影响文件精确审计表（100% 单仓 `TinyWarsClientInVite`）

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 修改 Core（网络） | 1 | [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts) | 新增并导出纯函数 `mergeRpcRequestOptions(defaults, overrides)` |
| 修改 Core（Proxy/Gateway） | 27 | 见下方 **28 个服务端 Proxy/Gateway 明细表**（[LobbyBadgeGateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/model/LobbyBadgeGateway.ts) 已 1/1 完成，无需改） | 为剩余 **280 个** `req*` 方法统一追加可选尾部 `options?: Networks_Manager.RpcRequestOptions`（`Chat_Gateway.reqGetAllMessages` 尾部命名 `rpcOptions?` 并做单飞独立 `abort`）；42 处默认 3rd-arg 统一走 `mergeRpcRequestOptions` |
| 修改 Core（桥接与懒回退） | 3 | [src/uiBridges/AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts)<br>[src/uiBridges/WarUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/WarUiBridge.ts)<br>[src/uiBridges/LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts) | `AppUiBridge` / `WarUiBridge` 增 `_baseHandlerToken` 与只读 `getBaseHandlerToken()`；`LegacyRuntime` 增 `installLazyBridgeFallback()` 与 `isLazyBridgeFallbackInstalled()`（覆盖 31 + 4 项） |
| 修改构建/发布工具 | 2（+1 按需） | [vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts)<br>[utils/publisher/index.js](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js)<br>*[utils/vite/inlineConstantMaps.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/vite/inlineConstantMaps.ts)（仅当 Vite 8 构建告警）* | `build.sourcemap = "hidden"`；`publisher` 剔除 `*.map` 并按 `clientVersion` 归档至 `<releaseDir>.sourcemaps/<clientVersion>/`；必要时为 `inlineConstantMaps.ts` 补零依赖行保留 V3 sourcemap |
| 新建测试 | 1 | `tests/proxy-rpc-options.test.mjs` | 零白名单 AST 守卫（28 个服务端 Proxy/Gateway）+ 代表性透传/默认值合并单测 |
| 扩展测试 | 6 | [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs)<br>[tests/chat-gateway-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/chat-gateway-sync.test.mjs)<br>[tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs)<br>[tests/ui-bridges.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ui-bridges.test.mjs)<br>[tests/publisher.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/publisher.test.mjs)<br>[tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs) | 详见 §7.2 测试矩阵 |

> [!NOTE]
> 三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）、全部缩放桥接与视图、`VisualAssets_SpriteManifest.ts`、`src/singlePlayerWars/LocalGateway.ts`、`index.html`、`package.json`、`tsconfig.json`、`eslint.config.ts` 均**零改动**。

#### 附：全部 28 个服务端 Proxy/Gateway 精确清单（实测 `302 = 22 已完成 + 280 待补`）

| # | 文件路径 | `total` | `already` | `missing` | 备注（特殊默认参数/签名） |
| :-: | :--- | :-: | :-: | :-: | :--- |
| 1 | `src/autoTourneys/mains/Gateway.ts` | 18 | 0 | 18 | 无默认 3rd-arg |
| 2 | `src/autoTourneys/rooms/Gateway.ts` | 5 | 0 | 5 | 无默认 3rd-arg |
| 3 | `src/broadcasts/Gateway.ts` | 6 | 0 | 6 | 无默认 3rd-arg |
| 4 | `src/campaigns/mains/Gateway.ts` | 12 | 0 | 12 | 4 处 `timeoutMs: 60_000`（L55/L68/L116/L130） |
| 5 | `src/campaigns/managements/Gateway.ts` | 14 | 0 | 14 | 1 处 `timeoutMs: 60_000`（L118） |
| 6 | `src/changeLogs/Gateway.ts` | 3 | 0 | 3 | 无默认 3rd-arg |
| 7 | `src/chat/Gateway.ts` | 5 | 0 | 5 | **特殊**：L86 `reqGetAllMessages`（单飞共享 + `timeoutMs: 60_000` L154）、L203 `reqUpdateReadProgress`（含默认 `timestamp` 参数） |
| 8 | `src/common/model/CommonProxy.ts` | 3 | 0 | 3 | 1 处 `timeoutMs: 60_000`（L30） |
| 9 | `src/coopCustomRoom/model/CcrProxy.ts` | 17 | 0 | 17 | 无默认 3rd-arg |
| 10 | `src/gameConfigs/Gateway.ts` | 1 | 0 | 1 | 无默认 3rd-arg |
| 11 | `src/gm/model/GmProxy.ts` | 8 | 0 | 8 | 1 处 `timeoutMs: 120_000`（L78 `reqGmUpdateReplayInfo`） |
| 12 | `src/leaderboard/model/LeaderboardProxy.ts` | 5 | 0 | 5 | 无默认 3rd-arg |
| 13 | `src/lobby/model/LobbyBadgeGateway.ts` | 1 | 1 | 0 | **已完成，无需修改** |
| 14 | `src/mail/model/MailProxy.ts` | 2 | 0 | 2 | 无默认 3rd-arg |
| 15 | `src/mapEditors/models/MeProxy.ts` | 6 | 0 | 6 | 3 处 `timeoutMs: 60_000`（L33/L60/L83） |
| 16 | `src/multiCustomRoom/model/McrProxy.ts` | 17 | 0 | 17 | 无默认 3rd-arg |
| 17 | `src/multiFreeRoom/model/MfrProxy.ts` | 17 | 0 | 17 | 1 处 `timeoutMs: 60_000`（L22） |
| 18 | `src/multiMatchRoom/model/MmrProxy.ts` | 11 | 0 | 11 | 无默认 3rd-arg |
| 19 | `src/multiPlayerWar/model/MpwProxy.ts` | 16 | 0 | 16 | 3 处 `timeoutMs: 60_000`（L79/L96/L193）+ 1 处 `silentErrorToast: true`（L221 `reqMpwCommonHandleBoot`） |
| 20 | `src/multiRankRoom/model/MrrProxy.ts` | 11 | 0 | 11 | 无默认 3rd-arg |
| 21 | `src/normalMap/model/NormalMapProxy.ts` | 21 | 0 | 21 | 4 处 `timeoutMs: 60_000`（L42/L69/L96/L171） |
| 22 | `src/replayWar/model/RwProxy.ts` | 8 | 0 | 8 | 3 处 `timeoutMs: 60_000`（L19/L43/L86） |
| 23 | `src/rogueLike/mains/Gateway.ts` | 23 | 0 | 23 | 5 处 `timeoutMs: 60_000`（L52/L66/L132/L193/L213） |
| 24 | `src/rogueLike/managements/Gateway.ts` | 16 | 0 | 16 | 1 处 `timeoutMs: 60_000`（L133） |
| 25 | `src/singlePlayerMode/model/SpmProxy.ts` | 13 | 0 | 13 | 8 处 `timeoutMs: 60_000`（L36/L44/L72/L96/L111/L127/L162/L174） |
| 26 | `src/timer/TimerProxy.ts` | 1 | 0 | 1 | 1 处 `timeoutMs: HEARTBEAT_TIMEOUT_MS`（L17） |
| 27 | `src/users/Proxy.ts` | 30 | 21 | 9 | 补齐 9 个未透传方法（含 L203 `timeoutMs: 60_000`）；L555/L606（`timeoutMs: 60_000`）手写三元改用 `mergeRpcRequestOptions` |
| 28 | `src/watchWar/model/WwProxy.ts` | 12 | 0 | 12 | 1 处 `timeoutMs: 60_000`（L103） |
| **合计** | **28 个文件（实改 27）** | **302** | **22** | **280** | **42 处默认 3rd-arg**（含 L203/L555/L606 共 3 处在 `Users/Proxy.ts`） |

> 另注：审计脚本统计的 `3RD-ARG` 行数恰好为 **42 条**（`4+1+1+1+1+3+1+4+4+3+5+1+8+1+3+1 = 42`），其中 `src/users/Proxy.ts` L555/L606 原本已有手写合并、其余 40 处为纯硬编码字面量。

### 2.2 Tri-barrel 导出顺序、零 TDZ 与既有守卫核验

以下导出行号均已在基线 `7fc14a6b` 实测确认：

- [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts)：
  - L7：`export * as Logger from "./Logger.ts";`
  - L8：`export * as UiBridges_AppUiBridge from "./uiBridges/AppUiBridge.ts";`
  - L9：`export * as UiBridges_WarUiBridge from "./uiBridges/WarUiBridge.ts";`
  - L14：`export * as UiBridges_LegacyRuntime from "./uiBridges/LegacyRuntime.ts";`
  - L18：`export * as AppSessions_BlockStore from "./appSessions/BlockStore.ts";`
- **TDZ 安全结论**：
  - `UiBridges_LegacyRuntime`（L14）已排在 `Logger`（L7）、`UiBridges_AppUiBridge`（L8）、`UiBridges_WarUiBridge`（L9）之后，模块内导入并调用这三者**天然零 TDZ**。
  - **严禁**在 `LegacyRuntime.ts` 顶层急切读取 `AppSessions_BlockStore`（L18，在其之后导出）；Block 重同步已完全交由 `AppUiBridge._recomputeHandler()` 内部懒同步机制闭环处理（见 §4.2）。
  - `Networks_Manager.mergeRpcRequestOptions` 位于 `src/networks/Manager.ts` 自身内，27 个 Proxy/Gateway 原本即已导入 `Networks_Manager`，**零新增跨模块依赖**。
- **既有守卫兼容**：
  - `tests/internal-modules.test.mjs`：零 Barrel 变动，三层单向依赖保持 100% 通过。
  - `tests/constant-map-inlining.test.mjs`：本单零新增 `ServerErrorCode`/`ClientErrorCode`/`TextType` 访问。

### 2.3 目标架构拓扑图与关键链路时序图

```mermaid
flowchart TD
    subgraph React["未来 React UI (src/react/**)"]
        Form["表单 / 搜索 / 列表组件"]
        Shell["React 根壳 (patchHandler 基础弹窗)"]
        Preview["地图预览覆盖层 (#tw-modal-root: 30)"]
    end

    subgraph Core["Core 层 (internal.ts)"]
        NM["Networks_Manager (+mergeRpcRequestOptions)"]
        PG["28 个服务端 Proxy/Gateway (302 req* 全透传)"]
        AUB["UiBridges_AppUiBridge (+getBaseHandlerToken)"]
        WUB["UiBridges_WarUiBridge (+getBaseHandlerToken)"]
        LR["UiBridges_LegacyRuntime (+installLazyBridgeFallback)"]
        AC["AppSessions_AppCore.bootstrap()"]
    end

    subgraph Legacy["Legacy 层 (internalLegacy.ts, 按需懒加载)"]
        LUS["LegacyUiShell (ensureLegacyEmbeddedReady)"]
        LUBA["LegacyUiBridgeAdapter (setBaseHandler 真实实现)"]
    end

    Form -->|"silentErrorToast / signal"| PG
    PG -->|"mergeRpcRequestOptions"| NM
    Shell -->|"1. patchHandler(Toast/Alert/Confirm/Error/Block)"| AUB
    Shell -->|"2. installLazyBridgeFallback()"| LR
    Shell -->|"3. bootstrap()"| AC
    LR -.->|"setBaseHandler (懒回退)"| AUB
    LR -.->|"setBaseHandler (懒回退)"| WUB
    AUB -->|"未迁原语触发"| LR
    WUB -->|"过场触发"| LR
    LR -->|"单飞确保就绪"| LUS
    LUS -->|"覆盖 baseHandler (token 递增)"| LUBA
```

```mermaid
sequenceDiagram
    participant C as "Core / React 调用方"
    participant A as "AppUiBridge / WarUiBridge"
    participant L as "LegacyRuntime (LazyFallback)"
    participant S as "LegacyUiShell / Adapter"

    Note over A,L: 启动期已调用 installLazyBridgeFallback() 记录 lazyToken
    C->>A: chooseSingleCoIdAsync(options)
    A->>L: 命中未接管的 lazy baseHandler
    L->>S: 单飞 ensureLegacyLoaded() + ensureLegacyEmbeddedReady()
    alt 加载成功且 Adapter 已替换 baseHandler
        S->>A: setBaseHandler(realAdapter) (token 递增 != lazyToken)
        L->>A: 重放调用 AppUiBridge.chooseSingleCoId(options)
        A->>S: 直达真实 Legacy 面板 (后续零开销)
    else chunk 404 / 断网 / 已卸载 / token 未变
        L->>L: Logger.warn()
        L->>C: 安全调用 callbackOnCancel() / resolve() (永不挂起)
    end
```

```mermaid
sequenceDiagram
    participant A as "调用方 A (即将卸载)"
    participant B as "调用方 B (持续展示)"
    participant G as "Chat_Gateway.reqGetAllMessages"
    participant N as "Networks_Manager.request"

    A->>G: reqGetAllMessages(opts, { signal: acA.signal })
    G->>N: 发起共享底层 RPC (不传入 acA.signal)
    B->>G: reqGetAllMessages(opts, { signal: acB.signal })
    Note over A,G: A 组件卸载触发 acA.abort()
    G-->>A: 独立 race 立即 resolve { ok: false, reason: "aborted" } + 清理监听
    Note over G,N: 共享底层 RPC 不受影响继续完成
    N-->>G: 返回服务端增量消息
    G-->>B: 正常更新 Chat_Store 并 resolve { ok: true, data }
```

---

## 3. 改造项 1：全量 28 个服务端 Proxy/Gateway `RpcRequestOptions` 透传与 AST 守卫（决策 1A）

### 3.1 `Networks_Manager.mergeRpcRequestOptions`（[src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts)）

在 `RpcRequestOptions` 类型定义附近导出以下纯函数：

```ts
export function mergeRpcRequestOptions(
    defaults  : RpcRequestOptions,
    overrides?: RpcRequestOptions,
): RpcRequestOptions {
    if (overrides == null) {
        return defaults;
    }
    return {
        timeoutMs        : overrides.timeoutMs !== undefined ? overrides.timeoutMs : defaults.timeoutMs,
        silentErrorToast : overrides.silentErrorToast !== undefined ? overrides.silentErrorToast : defaults.silentErrorToast,
        signal           : overrides.signal !== undefined ? overrides.signal : defaults.signal,
    };
}
```

- **语义约束**：
  - `overrides == null` 时直接返回 `defaults`（零多余对象分配）。
  - 严格按 `!== undefined` 逐字段覆盖，确保 `{ silentErrorToast: true }` 不会冲掉默认的 `timeoutMs: 60_000`，显式传 `{ silentErrorToast: false }` 可以覆盖 `reqMpwCommonHandleBoot` 的默认 `silentErrorToast: true`。
  - 保持 `signal`、`timeoutMs`、`silentErrorToast` 三个字段原样引用传递。
- **施工前提醒**：检查 `git status --short` 若发现 `src/networks/Manager.ts` 存在无关未暂存改动，先 `git diff src/networks/Manager.ts` 核实并完整保留。

### 3.2 27 个待改 Proxy/Gateway 统一改造规则与 42 处默认值合并

1. **普通方法（无默认 3rd-arg，共 238 处新增透传）**：
   - 在导出 `req*` 函数参数列表末尾追加 `options?: Networks_Manager.RpcRequestOptions`。
   - 将 `Networks_Manager.request(msgName, fillFn)` 改为 `Networks_Manager.request(msgName, fillFn, options)`。
2. **自带默认 3rd-arg 的方法（共 42 处）**：
   - 全部统一改为 `Networks_Manager.mergeRpcRequestOptions({ ...defaults }, options)`：
     - `timeoutMs: 120_000`：`src/gm/model/GmProxy.ts:L78`（`reqGmUpdateReplayInfo`）。
     - `timeoutMs: HEARTBEAT_TIMEOUT_MS`：`src/timer/TimerProxy.ts:L17`（`reqCommonHeartbeat`）。
     - `silentErrorToast: true`：`src/multiPlayerWar/model/MpwProxy.ts:L221`（`reqMpwCommonHandleBoot`）。
     - `timeoutMs: 60_000`：其余 **39 处**（含 `src/users/Proxy.ts` L203 及原手写三元合并的 L555/L606，以及 §2.1 附表列出的全部行号）。
3. **无参数 `req*` 方法**：直接改为 `reqXxx(options?: Networks_Manager.RpcRequestOptions)`。
4. **`src/users/Proxy.ts` 补齐的 9 个方法**：
   - `reqLogout`、`reqUserGetPublicInfo`、`reqUserGetPublicInfoArray`（合并 `timeoutMs: 60_000`）、`reqUserGetBriefInfoArray`、`reqUserGetOnlineStateArray`、`reqUserGetBriefInfo`、`reqUserGetOnlineState`、`reqUserGetUsersByNickname`、`reqUserGetOnlineUserIdArray`。
5. **返回类型与向后兼容性**：所有新增参数均为尾部可选，现有 100% 调用点零改动、返回类型不变。

### 3.3 `src/chat/Gateway.ts` 两处特殊签名精确设计

1. **`reqUpdateReadProgress`（[src/chat/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Gateway.ts#L203-L212)）**：
   ```ts
   export async function reqUpdateReadProgress(
       toCategory : Chat_Constants.ToCategoryId,
       toTarget   : number,
       timestamp  = Timer_TimerModel.getServerTimestamp(),
       options?   : Networks_Manager.RpcRequestOptions,
   ): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatUpdateReadProgress"]>>
   ```
   将 `options` 透传给 `Networks_Manager.request("MsgChatUpdateReadProgress", ..., options)`。

2. **`reqGetAllMessages`（[src/chat/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Gateway.ts#L86-L157)）**：
   ```ts
   export async function reqGetAllMessages(
       options?    : ReqGetAllMessagesOptions,
       rpcOptions? : Networks_Manager.RpcRequestOptions,
   ): Promise<GetAllMessagesRpcResult>
   ```
   - **单飞共享防连坐取消**：新增文件内纯辅助 `_raceWithAbortSignal(promise: Promise<GetAllMessagesRpcResult>, signal?: AbortSignal): Promise<GetAllMessagesRpcResult>`：
     - 若 `signal == null`，直接返回 `promise`。
     - 若 `signal.aborted`，直接返回 `{ ok : false, reason : "aborted" }`（零网络请求、零监听注册）。
     - 否则创建 `Promise`：注册一次性 `abort` 监听，在 `abort` 触发时 `resolve({ ok : false, reason : "aborted" })`；无论是 `promise` 先 settle 还是 `signal` 先 abort，都在清理函数里 `signal.removeEventListener("abort", onAbort)` 确保**零监听器泄漏**。
   - **入口与队列分支全覆盖**：
     - 入口最前检查 `if (rpcOptions?.signal?.aborted) return { ok : false, reason : "aborted" };`。
     - 若命中 `_inFlightSync` 且共享现有 `promise`：返回 `_raceWithAbortSignal(sharedPromise, rpcOptions?.signal)`。
     - 若触发新同步：传给底层 `_executeGetAllMessagesSync` 的 `rpcOptions` **剥离 `signal`**（仅保留 `timeoutMs` 与 `silentErrorToast` 并通过 `Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, sharedRpcOptions)` 合并），调用方自身仍通过 `_raceWithAbortSignal(promise, rpcOptions?.signal)` 获得独立取消语义。
     - 排队触发 `_pendingForceFullPromise` 时同样按调用方独立 `_raceWithAbortSignal`，且确保排队者的 `abort` 不会误清其他等待者的 `_pendingForceFull`。
   - **收益**：组件 A 卸载 abort 绝不会误杀组件 B 共享的聊天全量/增量同步，也不会产生底层无谓重拉。

### 3.4 新建 AST 静态守卫 `tests/proxy-rpc-options.test.mjs`

使用 TypeScript Compiler API（`ts.createSourceFile`）零白名单扫描 `src/**/*{Proxy,Gateway}.ts`（**唯一排除** `src/singlePlayerWars/LocalGateway.ts`）：

1. 断言发现的服务端 Proxy/Gateway 文件集合非空且总数 `>= 28`。
2. 断言每一个 `export [async] function req*`：
   - 最后一个形参必为可选（`questionToken != null`）且类型节点文本引用 `RpcRequestOptions`（如 `Networks_Manager.RpcRequestOptions`）。
3. 断言每一个 `Networks_Manager.request(...)` 调用：
   - 必有第 3 个参数（`args.length >= 3`）；
   - 第 3 参数只能是尾部选项形参标识符、或 `Networks_Manager.mergeRpcRequestOptions(...)` 调用（其第 2 实参为尾部选项形参标识符）、或 `src/chat/Gateway.ts` 中 `_executeGetAllMessagesSync` 受控传入的 `rpcOptions`（已剥离 `signal`）。
4. 配套运行时单测覆盖：
   - `Users_Proxy.reqUserGetPublicInfo` / `reqUserGetUsersByNickname` / `reqUserGetPublicInfoArray`（默认 `timeoutMs: 60_000` 可保留/可覆盖）透传 `signal` 与 `silentErrorToast`。
   - `MpwProxy.reqMpwCommonHandleBoot` 默认 `silentErrorToast: true`，传入 `{ silentErrorToast: false }` 可显式覆盖。
   - `GmProxy.reqGmUpdateReplayInfo` 默认 `timeoutMs: 120_000` 不被 `{ silentErrorToast: true }` 冲掉。
   - `TimerProxy.reqCommonHeartbeat` 默认心跳超时不被 `{ signal }` 冲掉。

---

## 4. 改造项 2：`LegacyRuntime.installLazyBridgeFallback()` 与 React-First 启动时序契约（决策 3A）

### 4.1 `AppUiBridge` 与 `WarUiBridge` 极轻量 Token 机制

在 [src/uiBridges/AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts) 与 [src/uiBridges/WarUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/WarUiBridge.ts) 各增加 6 行代码：

```ts
let _baseHandlerToken = 0;

export function getBaseHandlerToken(): number {
    return _baseHandlerToken;
}
```

- 在 `setHandler`、`resetHandler`、`setBaseHandler`、`clearBaseHandler` 四处（实际上 `resetHandler` 调 `setHandler`、`clearBaseHandler` 调 `setBaseHandler`，只需在 `setHandler` 与 `setBaseHandler` 两处）递增 `++_baseHandlerToken`。
- **`patchHandler` 与其 `revoke` 绝不递增 `_baseHandlerToken`**，以便精确区分“React 增量覆盖了某个弹窗”与“底层 `baseHandler` 已被 `LegacyUiBridgeAdapter` 接管或被外部清空/替换”。
- 对既有行为 100% 零影响。

### 4.2 `UiBridges_LegacyRuntime.installLazyBridgeFallback()`（[src/uiBridges/LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts)）

新增导出：

- `export function installLazyBridgeFallback(): () => void`
- `export function isLazyBridgeFallbackInstalled(): boolean`

模块状态：

- `_lazyFallbackActive: { readonly uninstall: () => void; readonly generation: number; readonly appToken: number; readonly warToken: number } | null`
- 安装时幂等：若已安装则直接返回既有 `uninstall`；否则先记录 `_resetGeneration`，调用 `UiBridges_AppUiBridge.setBaseHandler(lazyAppHandler)` 并捕获 `appToken = UiBridges_AppUiBridge.getBaseHandlerToken()`，再调用 `UiBridges_WarUiBridge.setBaseHandler(lazyWarHandler)` 并捕获 `warToken = UiBridges_WarUiBridge.getBaseHandlerToken()`。
- **内部共用 `_ensureLegacyBridgeReady(): Promise<boolean>`**：
  1. 捕获 `const active = _lazyFallbackActive; const gen = _resetGeneration;`
  2. 若 `active == null`，直接返回 `false`。
  3. 调用 `const handle = await ensureLegacyLoaded();`。
  4. 若 `handle.getInstalledMode() !== "full"`，调用 `await handle.ensureLegacyEmbeddedReady();`。
  5. 检查若 `_lazyFallbackActive !== active` 或 `_resetGeneration !== gen`，返回 `false`；否则返回 `true`。
  6. 任何异常均 `Logger.warn("[LegacyRuntime] lazy bridge fallback failed to load legacy runtime.", error)` 并返回 `false`（绝不向外抛未捕获 rejection；底层 `ensureLegacyLoaded()` 已负责 `ClientErrorReporter` 单次上报）。

#### 完整 **31 + 4 项**行为矩阵

| 分组 | 数量 | 方法清单 | 触发后行为 | 失败 / 卸载 / `token` 未变兜底 |
| :--- | :-: | :--- | :--- | :--- |
| **零下载只读/关闭** | 2 | `isChatPanelOpen`<br>`closeBlock` | `isChatPanelOpen`：无 handle 返回 `false`，有则 `checkIsLegacyPanelOpen("ChatPanel")`<br>`closeBlock`：无 handle 直接 no-op，有则 `void closeLegacyPanel("CommonBlockPanel")` | 全程**零触发** `ensureLegacyLoaded()` |
| **Block 专有同步** | 1 | `openBlock` | 触发 `void _ensureLegacyBridgeReady()`；当 `LegacyUiBridgeAdapter.install()` 执行 `setBaseHandler` 时，`AppUiBridge._recomputeHandler()` 会自动检测 `didBlockHandlerChange && blockStore.getActiveEntry() != null` 并重同步最新活跃 Block（加载途中若已 `releaseBlock` 则不会误开，也不会双开） | 若 `token === active.appToken`（如异常 mock 未替换 `baseHandler`），仅 `Logger.warn` 并退出，**零递归** |
| **非阻塞展示** | 10 | `showToast`、`showToastLang`、`showError`、`showHelp`、`showMap`、`showCoInfo`、`showUserInfo`、`openRlwPostBattleConfirm`、`openRlwTalentReward`、`openRlwRunSummary` | `void _ensureLegacyBridgeReady().then(ok => ...)`；仅当 `ok` 且 `AppUiBridge.getBaseHandlerToken() !== active.appToken` 时重放调用 `UiBridges_AppUiBridge[key](...args)`（**尊重期间新挂的 React `patchHandler`**） | `Logger.warn` 后安静返回，零未捕获 rejection、零无限递归 |
| **回调结算弹窗（`Alert` / `Confirm`）** | 2 | `showAlert`<br>`showConfirm` | 同上重放 `UiBridges_AppUiBridge[key](options)` | 失败/未变时：`showAlert` 调 `options.callbackOnClose?.()`（否则 `options.callback?.()`）；`showConfirm` 调 `options.callbackOnClose?.()`（否则 `options.callbackOnCancel?.()`） |
| **回调结算弹窗（输入/选择器）** | 16 | `inputText`、`inputInteger`、`inputNullableInteger`、`inputShortLangText`、`inputLanguageText`、`inputDuration`、`chooseSingleNumber`、`chooseMultiNumber`、`chooseMultiInteger`、`chooseCoAndColor`、`chooseSingleMapEditorSlot`、`chooseSingleSkinId`、`chooseSingleCoId`、`chooseMultiUnitType`、`chooseSingleNormalMapId`、`chooseSingleSpmSaveSlot` | 同上重放 `UiBridges_AppUiBridge[key](options)` | 失败/未变时统一调用 `options.callbackOnCancel?.()`（确保全部 **19 个 `*Async`** 在 chunk 失败或卸载时**永不永久挂起**） |
| **`WarUiBridge` 过场** | 4 | `showBeginTurn`、`showCaptureProgress`、`showBigDialogue`、`showSmallDialogue` | `async options => { const ok = await _ensureLegacyBridgeReady(); if (ok && WarUiBridge.getBaseHandlerToken() !== active.warToken) return UiBridges_WarUiBridge[key](options); Logger.warn(...); }` | 失败/未变时 `Logger.warn` 并 `resolve()`，**绝不卡死战局操作队列** |

> **安全边界检查**：
> - `showAlert` / `showConfirm` / 16 项输入选择器触发的兜底回调均包裹在 `try/catch` 内（`Logger.warn`），防止上层回调异常产生 unhandled rejection。
> - **幂等安全卸载**：`uninstall()` 先清 `_lazyFallbackActive = null`，然后**仅在** `AppUiBridge.getBaseHandlerToken() === active.appToken` 时调用 `AppUiBridge.clearBaseHandler()`；**仅在** `WarUiBridge.getBaseHandlerToken() === active.warToken` 时调用 `WarUiBridge.clearBaseHandler()`。因此如果此时真实 `LegacyUiBridgeAdapter` 已接管，卸载 fallback 绝不会误清真实适配器，也绝不会误清 React `patchHandler`。
> - **`resetForTest()`**：对称调用活跃 fallback 的 `uninstall()`（若仍在位）。

### 4.3 React-First 启动时序契约（无隐藏缓冲队列）

未来 React 入口（如 `src/react/mountApp.tsx`）由 `src/Main.ts` 动态导入后，必须严格按以下 3 步顺序执行：

```ts
// 1. 加载 Core barrel（不预加载 board / legacy）
const core = await import("../internal.ts");

// 2. 挂载 React 根壳 -> 先 patchHandler 接管基础弹窗/Toast/Block，再装懒回退 baseHandler
const revokeCorePatches = core.UiBridges_AppUiBridge.patchHandler({
    showToast     : reactToast.show,
    showToastLang : textType => reactToast.show(core.Lang_Utils.getText(textType)),
    showAlert     : reactModal.alert,
    showConfirm   : reactModal.confirm,
    showError     : reactModal.error,
    openBlock     : reactBlock.open,
    closeBlock    : reactBlock.close,
});
const uninstallFallback = core.UiBridges_LegacyRuntime.installLazyBridgeFallback();

// 3. 启动 Core（此时所有早期网络提示、IDB 警告、版本升级弹窗都有明确去向）
await core.AppSessions_AppCore.bootstrap({
    // ...
});
```

- 保持 `AppUiBridge` 纯粹无隐式队列，逻辑简单且测试确定性高。
- 已有 `startLegacyApp()` 路径（Full Legacy 模式）**不调用** `installLazyBridgeFallback()`，行为 100% 不变。

---

## 5. 改造项 3：Vite `sourcemap: "hidden"` 与 `utils/publisher/index.js` `.map` 隔离归档（决策 4A）

### 5.1 [vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts) 与 `inlineConstantMaps.ts` 预案

1. 在 `vite.config.ts` 的 `build` 配置内新增：
   ```ts
   build : {
       outDir          : "dist",
       sourcemap       : "hidden",
       rolldownOptions : { ... },
   },
   ```
   - 效果：生成 `dist/assets/*.js.map`，但每个 `dist/assets/*.js` **不含** `//# sourceMappingURL=` 注释。
2. **构建期 Rolldown 告警核验预案（[utils/vite/inlineConstantMaps.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/vite/inlineConstantMaps.ts#L663-L667)）**：
   - 当前 `transform()` 返回 `{ code: result.code, map: null }`。
   - Phase 3 落地后运行 `npm run build`，检查输出是否出现 `Sourcemap is likely to be incorrect` 或类似告警。
   - **若无告警**：保持 `inlineConstantMaps.ts` 零改动。
   - **若出现告警**：在 `inlineConstantMaps.ts` 新增零依赖最小行保留 V3 sourcemap 生成器（因常量内联全部是单行三段式成员访问替换为数字字面量，总行数严格不变；只需为 `code` 生成每行 `AAAA` / 列映射或精确段映射 VLQ 即可消除告警并保证压缩报错行号精确）。

### 5.2 [utils/publisher/index.js](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js) 隔离归档设计（零改动 `TinyWarsExternals`）

新增纯函数与改造点（全部通过 `module.exports` 导出以支持零副作用单测）：

1. **`isSourceMapPath(filePath)`**：
   - 返回 `typeof filePath === "string" && /\.map$/i.test(filePath)`（兼容大小写 `.MAP`）。
2. **`getSourceMapArchiveDir(releasePath, clientVersion)`**：
   - 使用 `path.resolve(releasePath)` 消除尾斜杠（如 `release/out/` 与 `release/out` 归一化结果一致）。
   - 返回 `path.join(path.dirname(normalized), `${path.basename(normalized)}.sourcemaps`, clientVersion)`。
   - 若 `releasePath` 或 `clientVersion` 为空串/非法值，显式抛 `Error`。
   - **说明**：归档目录与 `releasePath` 同级且位于发布站点根目录之外，**100% 零改动 `TinyWarsExternals/utils/Publisher/PublishConfig`**。
3. **`copyDistToRelease(distPath, releasePath, fsImpl = fs)`**：
   - 保持现有 `rmSync(releasePath, { recursive: true, force: true })` → `mkdirSync(releasePath, { recursive: true })` 顺序。
   - `cpSync` 选项改为：
     ```js
     fsImpl.cpSync(distPath, releasePath, {
         recursive : true,
         filter    : src => !isSourceMapPath(src),
     });
     ```
   - 确保任何层级下的 `*.map` 都不会进入公网 `releasePath`。
4. **`archiveSourceMaps(distPath, archiveDir, fsImpl = fs)`**：
   - 递归遍历 `distPath`（使用 `fsImpl.readdirSync(dir, { withFileTypes: true })`），收集所有命中 `isSourceMapPath(entry.name)` 的文件相对路径。
   - 若收集数量为 `0`，直接返回 `0`（不创建空归档目录）。
   - 否则执行 `fsImpl.rmSync(archiveDir, { recursive: true, force: true })` → `fsImpl.mkdirSync(archiveDir, { recursive: true })` → 按相对路径创建父目录并 `fsImpl.cpSync(srcFile, dstFile)`（保留 `assets/*.js.map` 目录结构），返回归档文件数量 `number`。
5. **`main()`**：
   - 在 `copyDistToRelease(DESTINATION_PATH, publishConfig.clientReleasePath)` 之后调用：
     ```js
     const archiveDir = getSourceMapArchiveDir(publishConfig.clientReleasePath, clientVersion);
     const archivedCount = archiveSourceMaps(DESTINATION_PATH, archiveDir);
     console.log(`Archived ${archivedCount} sourcemap file(s) to ${archiveDir}`);
     ```

---

## 6. 工程 ADR 与 React-First 前置契约（决策 2D & 5A）

本节为正式架构决策记录（ADR），约束后续 React-First 壳层与垂直切片开发，本单不涉及对应代码修改：

### 6.1 ADR-1：棋盘与全屏地图预览缩放策略及 `#tw-modal-root` 层级契约

- **缩放交互决策**：无论是战场棋盘（`WarView`）还是全屏地图预览（`MapPreviewHost`），均**不新增**屏幕 `+`/`-` 缩放按钮，维持现有滚轮以指针为中心缩放、移动端双指捏合缩放、单指/鼠标拖拽平移及战场键盘 `+`/`-` 缩放；打开地图预览时 `UiZoomableMap` 自动按安全区居中适应视口。本单零改动 `MapPreviewBridge`、`MapPreviewHost`、`BoardCameraBridge`、`BoardHost`、`UiZoomableComponent`、`UiZoomableMap`。
- **React 全屏地图预览覆盖层层级契约**：
  - 打开 `MapPreviewBridge` 时，`CanvasSurfaceBridge.shouldElevateCanvas` 为 `true`，`DomHost` 会将 `.egret-player` 抬升至 `z-index: 25`（压住 `#tw-ui-root: 20`，低于 `#tw-modal-root: 30`）。
  - 因此，未来 React 渲染的全屏地图预览覆盖层（标题、关闭、旋转/翻转、地图信息、评分、试玩/编辑按钮等）**必须通过 Portal 挂载到 `#tw-modal-root`**，并在响应 `yieldReactOverlaysBelowSeq` 时使用 `CanvasSurfaceBridge.getSnapshot().mapPreviewOrderSeq` 参与跨栈避让，避免从地图预览中打开未迁移 Legacy 弹窗时被预览工具栏反盖。

### 6.2 ADR-2：`coBust` 91 份单帧 JSON 策略与 UI 资产分流红线

- **`coBust`（91 份单帧 JSON）决策**：当前仅 3 处旧代码引用 `Helpers_ImageSource.getCoBust()`（`BwBigDialoguePanel`、`CampaignMapInfoPage`、`UiCoInfo`），且 `coBustXXXX.json` 包含 `300×450` 原画布的裁切偏移（`offX`/`offY`）。本单**不修改** `VisualAssets_SpriteManifest` 与 `default.res.json`，现有 `SpriteManifest.resolveSpriteAsync("coBustXXXX")` 开箱可用；留待首个展示 CO 立绘的 React 切片上线时，依据真实卡片/对话布局实测决定：
  - 若需原画布脚底精准对齐：继续复用 `SpriteManifest`；
  - 若用 Tailwind `object-contain object-bottom` 已足够对齐且想省掉单帧 JSON 请求：届时再顺手补 ~10 行直出 `.webp` URL helper。
- **资产分流红线**：
  - **游戏领域美术资产**（CO 立绘/头像/眼神条、玩家头像、勋章、地形/单位/天气/Buff、地图缩略图、势力/在线状态色 Token）：统一经 `VisualAssets_SpriteManifest`、`VisualAssets_MapThumbnailRenderer`（配合租约 API）与 `VisualAssets_ColorTokens` 消费。
  - **纯 UI 壳层控件与通用图标**（按钮、卡片边框、弹窗外壳、关闭/刷新/箭头/锁/设置/搜索等）：全面采用 **Tailwind CSS + 内联 SVG**，不再搬运 `common_json` / `common2_json` 中的旧 Egret 九宫格切片。

### 6.3 ADR-3：`src/react/**` 工具链严格度、分包预留与双轨测试策略

- **TypeScript 与 ESLint 严格度**：
  - 根 [tsconfig.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/tsconfig.json) 保持 `noUnusedLocals: false` / `noUnusedParameters: false` 以兼容 382 个旧 Legacy 面板。
  - 装 React 时为 `src/react/**` 开启 `jsx: "react-jsx"` 与独立严格未使用变量检查（建议通过 `tsconfig.react.json` 继承主配置覆盖 `noUnusedLocals: true` / `noUnusedParameters: true`，并在 `npm run check` 串行校验）；同时在 [eslint.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/eslint.config.ts#L78-L87) 既有 `src/react/**/*.{ts,tsx}` 分区补齐 `eslint-plugin-react-hooks`。
- **Vite 8 分包预留**：
  - 装 React 后在 [vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts) 的 `codeSplitting.groups` 预留 `vendor-react`（高优先级匹配 `node_modules/{react,react-dom,scheduler}`），避免业务代码迭代破坏基础依赖缓存；低频重型 React 页面（地图编辑器/战争事件编辑器、伤害计算器/图鉴、GM 管理）走动态 `import()` 懒加载。
- **测试双轨策略**：
  - 现有 100+ 份 Core / Board / 契约 / AST 守卫单测继续走高速 `node --experimental-vm-modules --test`（**不魔改** [tests/module-loader.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/module-loader.mjs) 去强撑 JSX/CSS/DOM）。
  - 未来 `src/react/**` 组件交互测试引入独立的 `vitest` + `@testing-library/react`（配合 `jsdom` 或 browser mode）。

---

## 7. 分阶段施工计划、测试与 AST 守卫矩阵、产物核验与真机 E2E 方案

### 7.1 4 个 Phase 实施清单

- **Phase 1（Proxy/Gateway 全量透传）**：
  1. 检查 `git status --short` 并保护无关改动（特别是 `src/networks/Manager.ts`）。
  2. 在 `src/networks/Manager.ts` 导出 `mergeRpcRequestOptions`。
  3. 修改 §2.1 附表全部 **27 个**待改 Proxy/Gateway 文件，补齐 **280 个** `req*` 可选尾部 `RpcRequestOptions` 并统一 **42 处**默认 3rd-arg 合并。
  4. 落实 `src/chat/Gateway.ts` 的 `reqGetAllMessages` 单飞独立 `abort` race（含零监听泄漏）与 `reqUpdateReadProgress` 默认参数兼容。
- **Phase 2（React-First 桥接懒回退）**：
  1. 在 `src/uiBridges/AppUiBridge.ts` 与 `src/uiBridges/WarUiBridge.ts` 新增 `_baseHandlerToken` 与 `getBaseHandlerToken()`。
  2. 在 `src/uiBridges/LegacyRuntime.ts` 新增 `installLazyBridgeFallback()`、`isLazyBridgeFallbackInstalled()` 与 `resetForTest()` 对称复位，完整覆盖 31 + 4 项行为矩阵。
- **Phase 3（Hidden SourceMap 归档 + 完整单测/AST 守卫）**：
  1. `vite.config.ts` 开启 `build.sourcemap = "hidden"`。
  2. `utils/publisher/index.js` 实现 `isSourceMapPath`、`getSourceMapArchiveDir`、`copyDistToRelease` filter、`archiveSourceMaps` 及 `main()` 接入。
  3. 新建 `tests/proxy-rpc-options.test.mjs`，扩展 §7.2 列出的 6 份测试文件。
  4. 运行 `npm run build` 检查是否存在 Vite 8 / Rolldown sourcemap 警告；若存在，按 §5.1 预案补 `inlineConstantMaps.ts` 最小行保留 V3 sourcemap 并复测。
- **Phase 4（全量门禁、产物核验、真机冒烟与验收回写）**：
  1. 执行：`npx eslint .`、`npm run check`、`npm test`、`npm run build`。
  2. 核验 `dist/assets/`：`*.js` 均无 `sourceMappingURL=` 注释且对应 `*.js.map` 齐全；演练一次 `copyDistToRelease` + `archiveSourceMaps` 到临时目录（验证后立即清理临时目录）确认公网目录零 `.map`、归档目录结构完整。
  3. 使用 `chrome-devtools-local` MCP 在 `vite preview` 下执行轻量冒烟（见 §7.3），确认零 console 报错、隐藏 sourcemap 下主流程正常。
  4. 回写本文档 §8 验收记录，复核三仓 `git status --short`。

### 7.2 精确测试与 AST 守卫矩阵（新建 1 + 扩展 6）

| 性质 | 测试文件 | 核心断言内容 |
| :-: | :--- | :--- |
| **新建** | `tests/proxy-rpc-options.test.mjs` | ① 零白名单 AST 守卫扫描 28 个服务端 Proxy/Gateway（仅排除 `LocalGateway.ts`）：每个导出 `req*` 末尾必有可选 `RpcRequestOptions` 参数，每个 `Networks_Manager.request()` 必传受控第 3 参数；② 代表性运行时断言：`Users_Proxy`（含 `reqUserGetPublicInfoArray` 保留 `timeoutMs: 60_000`）、`MpwProxy.reqMpwCommonHandleBoot`（默认 `silentErrorToast: true` 可被 `{ silentErrorToast: false }` 覆盖）、`GmProxy.reqGmUpdateReplayInfo`（默认 `120_000`）、`TimerProxy.reqCommonHeartbeat`（默认心跳超时）透传 `signal` / `silentErrorToast` / `timeoutMs` |
| 扩展 | [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs) | `mergeRpcRequestOptions` 覆盖矩阵：`overrides` 为 `undefined` 返回 `defaults` 原引用、逐字段 `!== undefined` 覆盖、`false` 可覆盖 `true`、`signal` 原引用透传 |
| 扩展 | [tests/chat-gateway-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/chat-gateway-sync.test.mjs) | `reqGetAllMessages` 单飞独立取消：已 aborted 直接返回 `"aborted"` 不发请求；A/B 共享同一 `_inFlightSync` 时 A abort 立即 resolve `"aborted"` 且不连坐取消底层 RPC、B 正常拿到数据并更新 `Chat_Store`；`abort` 监听器结算后必清理；`reqUpdateReadProgress` 兼容 2/3/4 参并透传 `rpcOptions` |
| 扩展 | [tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs) | `installLazyBridgeFallback()` 全矩阵：① 幂等安装/卸载与 `isLazyBridgeFallbackInstalled()`；② `isChatPanelOpen` / `closeBlock` 未加载时零下载；③ 未迁 `AppUiBridge` / `WarUiBridge` 触发单飞加载并在真实 `baseHandler` 接管后准确重放且尊重期间新挂的 React `patchHandler`；④ `openBlock` 不双开/不误开；⑤ chunk 404 / 失败 / `token` 未变时：`showAlert` 结算 `callbackOnClose ?? callback`、`showConfirm` 结算 `callbackOnClose ?? callbackOnCancel`、16 项输入/选择器结算 `callbackOnCancel`、`WarUiBridge` 4 项安全 resolve 不阻塞队列、零无限递归；⑥ 真实 adapter 接管后调 `uninstall()` 不误清真实 adapter；⑦ `resetForTest()` 对称复位 |
| 扩展 | [tests/ui-bridges.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ui-bridges.test.mjs) | `AppUiBridge.getBaseHandlerToken()` 与 `WarUiBridge.getBaseHandlerToken()` 在 `setHandler` / `setBaseHandler` / `clearBaseHandler` / `resetHandler` 时递增，在 `patchHandler` 与 `revoke` 时保持不变 |
| 扩展 | [tests/publisher.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/publisher.test.mjs) | 适配既有 `copyDistToRelease` mock `cpSync` 选项断言（含 `filter`）；新增测试：`isSourceMapPath`（大小写 `.map`/`.MAP`）、`getSourceMapArchiveDir`（尾斜杠归一化、空参抛错）、`copyDistToRelease` 剔除各级 `*.map`、`archiveSourceMaps` 保留嵌套目录结构且无 `.map` 时返回 `0` 不建空目录 |
| 扩展 | [tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs) | 扩展 `dist/` 产物守卫：存在 `dist/assets/` 时校验每个 `*.js`（含 `index`/`core`/`board`/`legacy`）内**不含** `sourceMappingURL=`，且存在对应的 `*.js.map` 文件 |

### 7.3 关键陷阱清单与真实 Chrome 冒烟验证方案

**关键陷阱清单**：
1. **`reqGetAllMessages` 绝不能把调用方的 `signal` 传入共享底层 RPC**：否则任意组件卸载会中断其他组件正在等待的增量同步。
2. **`installLazyBridgeFallback()` 严禁在 `LegacyRuntime.ts` 顶层引用 `AppSessions_BlockStore`**：`internal.ts` 中 `LegacyRuntime`（L14）早于 `BlockStore`（L18），顶层引用会引入 TDZ。
3. **重放保护必须比较 `getBaseHandlerToken()`**：防止测试 mock 或异常 `LegacyUiShell` 未替换 `baseHandler` 时触发无限递归爆栈。
4. **`copyDistToRelease` 的 `cpSync` filter 与 `archiveSourceMaps` 须保留 `assets/` 层级**：避免扁平化覆盖同名文件。
5. **保持 `tests/internal-modules.test.mjs` 的 `Main.ts` 守卫与 `dist/` preloading 断言不变**，新增 hidden sourcemap 断言不得影响未构建 `dist/` 时的 `t.skip(...)` 行为。

**真实 Chrome 冒烟验证（`chrome-devtools-local` MCP，`vite preview`）**：
1. 启动 `npm run preview`，通过 `chrome-devtools-local` 打开页面并检查网络面板与控制台：确认无 `*.js.map` 请求、JS 响应不含 `sourceMappingURL=`、控制台零错误。
2. 验证正常启动、加载并进入登录/游客大厅链路无回归（含 `Chat_Gateway` 增量同步、`Users_Proxy` 信息拉取正常）。
3. 核验 `git status --short` 确保未遗留临时验证文件或对 Server/Externals 仓库的意外修改。

---

## 8. Phase 4 验收结果记录（2026-12-31）

- [x] Phase 1：`mergeRpcRequestOptions` + 27 个 Proxy/Gateway（280 `req*` / 42 处默认值合并）+ `Chat_Gateway` 单飞独立 `abort`（Client `912d2e3e`）
- [x] Phase 2：`AppUiBridge` / `WarUiBridge` `getBaseHandlerToken()` + `LegacyRuntime.installLazyBridgeFallback()`（31 + 4 项）（Client `ddda5224`）
- [x] Phase 3：`vite.config.ts` `sourcemap: "hidden"`（构建期零 Rolldown sourcemap 警告，`inlineConstantMaps.ts` 无需改动）+ `utils/publisher/index.js` `.map` 隔离归档 + 新建 1 份 / 扩展 6 份测试（Client `cc686087`）
- [x] Phase 4 门禁：`npx eslint`（22 个干净变动文件 `0` error / `0` warning；`npx eslint .` 确认 `dist/**` 已忽略）、`npm run check`、`npm run testEgretCircleRef`、定向 7 文件矩阵、全量 `npm test`、`npm run build` 全绿
- [x] `dist/` 产物校验：零 `sourceMappingURL=`、`.js.map` 齐全（4 份 V3 map）、模拟发布隔离归档通过并已清理临时目录
- [x] Chrome 冒烟验证（`chrome-devtools-local` MCP，`vite preview`）通过，零 `.map` 请求，控制台零错误
- [x] 三仓 `git status --short` 核验：仅 Client 含预期 Phase 4 文档提交（并保留原有未暂存 `src/networks/Manager.ts` 本地开发 URL 覆盖，未暂存/未提交），Server / Externals 零改动

### 实测明细

- **单仓提交基线（零 `TinyWarsGameServerCs` / `TinyWarsExternals` / `CommonProto.proto` / 根 `README.md` 改动）**：
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`8bc86dbe`（设计文档落盘）、`912d2e3e`（Phase 1）、`ddda5224`（Phase 2）、`cc686087`（Phase 3）及本次 Phase 4 验收回写。
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`73a09d14`（工作区干净）。
  - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`（工作区干净）。
- **自动化验证结果（`TinyWarsClientInVite`）**：
  - `npx eslint`（22 个 Phase 0E-4d 干净变动文件）：exit `0`（`0` errors，`0` warnings）。
  - `npx eslint . --format json`：`totalFiles: 2935`，`distFiles: 0`（确认 `dist/**` 已忽略），存量未改动文件与原有未暂存 `src/networks/Manager.ts` 合计 `filesWithIssues: 1827`、`totalErrors: 35017`、`totalWarnings: 166`（未改动存量历史行或放宽 `eslint.config.ts`）。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` errors）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`9.44s`）。
  - 定向 7 文件测试矩阵（§7.2：`proxy-rpc-options`、`ws-rpc-manager`、`chat-gateway-sync`、`legacy-runtime`、`ui-bridges`、`publisher`、`internal-modules`）：exit `0`，**77 / 77** 通过（`0` 失败，`0` 跳过，`18.46s`；含 `Production dist JS chunks emit hidden sourcemaps without sourceMappingURL comments` 与 `Client registers exact 97 unique push listeners`）。
  - 全量 `npm test`：exit `0`，**1070 / 1070** 通过（`0` 失败，`0` 取消，`0` 跳过，`191.03s`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3234` modules，`2.20s`）；构建日志扫描 `sourcemap|warning|warn|error` 仅含既有 `chunkSizeWarningLimit` 提示，**`0`** 条 Vite 8 / Rolldown sourcemap 警告（`utils/vite/inlineConstantMaps.ts` 保持零改动）。
- **`dist/` 产物核验与 Publisher 隔离归档演练**：
  - `dist/index.html`：含 `0` 处 `.js.map` 引用，`<link>` 仅含 `favicon.ico`（`0` 个 `board-`/`legacy-`/`AllSkins-` 预载）。
  - `dist/assets/*.js`（5 份，全部确认 `0` 处 `sourceMappingURL=`）：`rolldown-runtime-XKyaHtl9.js`（`726 B`）、`index-DZeZR3K5.js`（`5,095 B`）、`board-BsvDZlF8.js`（`512,558 B`）、`legacy-V3rvoKUU.js`（`2,711,790 B`）、`core-DWUKhzLx.js`（`5,007,812 B`）。
  - `dist/assets/*.js.map`（4 份，均通过 JSON 解析且 `version === 3`、`sources.length > 0`、`mappings.length > 0`）：`index-DZeZR3K5.js.map`（`10,202 B`，`2` sources）、`board-BsvDZlF8.js.map`（`2,110,785 B`，`52` sources）、`legacy-V3rvoKUU.js.map`（`10,510,467 B`，`417` sources）、`core-DWUKhzLx.js.map`（`23,013,891 B`，`2707` sources）。
  - 临时目录演练（`os.tmpdir()/tw-phase0e4d-pub-drill-*`）：`copyDistToRelease` 输出 `389` 个文件且 **`0`** 个 `.map` 文件；`getSourceMapArchiveDir(releaseDir, "26.1231.0015")` 精确返回 `release.sourcemaps/26.1231.0015`；`archiveSourceMaps` 返回 `4` 并完整保留 `assets/<chunk>.js.map` 层级与字节大小；演练后临时目录已删除并确认不存在。
- **真实 Chrome（`chrome-devtools-local` MCP）`vite preview` 冒烟验证**：
  - 环境：复用本机已运行 `Twgs.MainServer`（`DevelopmentA`，`http://127.0.0.1:4000/healthz` -> `{"status":"ok"}`，MySQL `3306`）；临时启动 `vite preview`（`http://127.0.0.1:4173/`）；使用 `isolatedContext: "phase0e4d-preview"`。
  - 启动与 Hidden SourceMap 核验：`#outLoadingLayer` 正常退出、`<canvas>` 渲染 `1280×720`；`AllSkins-BTNAzpvL.json` 在 `legacy-V3rvoKUU.js` 之后加载（`200`）；`http://localhost:4000/api/bootstrap` 与 `/api/config/A0000000.bin?h=7f152b6cda25` 均返回 `200`；`performance.getEntriesByType("resource")` 与全部 34 条网络请求中 **`0`** 个 `.map` 请求；实时 `fetch` 全部 5 份 `.js` 响应体均 `hasSourceMappingURL: false`。
  - 主流程冒烟：登录页点击蓝色 `Guest` 按钮成功以游客 `Player_1000043`（`ID: 1000043`）进入大厅（截图确认）；打开 `Online Chat` 并点击刷新触发 `Chat_Gateway.reqGetAllMessages`，正常展示 `"No Messages"`（截图确认）；关闭聊天并打开 `My Profile` 触发 `Users_Proxy` 拉取，正常展示 `User ID: 1000043` / 注册与活跃时间 / `Rank Score: 1200 (Unlisted)`（截图确认）；全程 **`0`** 个控制台错误、**`0`** 个失败 HTTP 请求。
- **红线与清理确认**：
  - `git diff --stat 8bc86dbe..HEAD -- src/internal.ts src/internalBoard.ts src/internalLegacy.ts package.json tsconfig.json eslint.config.ts index.html README.md src/singlePlayerWars/LocalGateway.ts src/uiBridges/MapPreviewBridge.ts src/uiBridges/BoardCameraBridge.ts src/stages/MapPreviewHost.ts src/stages/BoardHost.ts src/visualAssets/SpriteManifest.ts src/helpers/ImageSource.ts` 完全为空。
  - 已关闭临时 Chrome 标签页 `84`（仅保留预存标签页 `4`），已停止本次临时启动的 `vite preview` 进程（未触碰预存 `Twgs.MainServer` PID `34724` 与 `vite dev` PID `34116`）；未在三仓遗留任何临时文件。
