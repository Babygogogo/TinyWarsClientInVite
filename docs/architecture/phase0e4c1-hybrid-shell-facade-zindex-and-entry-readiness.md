# Phase 0E-4c1：混跑壳层懒打开门面、`Block` 输入锁、动态 Z-index、`screenAdapterMode` 切换与入口预整备设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4c1**（100% 单仓纯前端 `TinyWarsClientInVite`、**零** `CommonProto.proto` / **零** `TinyWarsGameServerCs` / **零** `TinyWarsExternals` / **零** `langTextGenerator` / **零** `.exml` / **零** `AllSkins.json` / **零** `default.res.json` / **零** 三份 Barrel 改动：扩充 `UiBridges_PanelOpenDataMap`（`98 → 134` 项）并在 `UiBridges_LegacyRuntime` / `LegacyRuntimeHandle` / `LegacyUiShell` 建立 Core 侧统一旧面板懒打开/关闭/查询门面；修复 `NavigationOverlayCoordinator` 在 `BlockStore.isBlocked && legacyBlockOrderSeq <= 0` 时持有 `InputGate`；扩展 `CanvasSurfaceBridge` 与 `GamePanels_Manager` 的 `hasPendingLegacyOverlay` + `shouldElevateCanvas` 并由 `DomHost` + `index.html` 实现 `.egret-player (25)` / `#TextInputContainer (26)` / `#TransparentTouchLayer (27)` 动态层级抬升；为 `BoardHost` 新增镜头快照/还原 API 并在 `LegacyUiShell` `"hybrid"` 模式实现 `screenAdapterMode` `0 ↔ >0` 自动切换与还原；为 `Main.ts` 接入分阶段 `vite:preloadError` 兜底；在 `index.html` 预置防 Tailwind Preflight 冲垮样式；放宽 `tests/internal-modules.test.mjs` 允许 `Main.ts` 动态导入 `./react/*.ts(x)`；以及完整测试矩阵、AST 守卫、`dist/` 产物依赖图校验与真实 Chrome 4 场景 E2E 验收方案）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-30 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（Client `refactor_for_ui_2`：`f5725497` + `a339fbeb` + `f08d46fe` + `82e98c1d` + 本次 Phase 4 修复与验收回写；Server `c1e2cc05` / Externals `bb8e78ed2` 零改动；详见 §8）。
>
> **前置基线**：`0A`～`0E-4b2b`、`0D-1`～`0D-6b2` 已完成（Client `refactor_for_ui_2` @ `81271dcd` / Server @ `c1e2cc05` / Externals @ `bb8e78ed2`）。
>
> **后续关联路线**：
> - `0E-4c2`（纯前端）：`utils/vite/inlineConstantMaps.ts` 封堵别名/命名空间/直导绕过、`eslint.config.ts` 补 `ignores`、`utils/publisher/index.js` 严格替换断言与 `rmSync(..., { force: true })`、`AllSkins.json` 移出 `AssetLoader` 通配 glob 改为 `ResManager.ts` 独立 `?url` 导入、`VisualAssets_SpriteManifest.ensureInitialized()` 启动期并行预热、`NormalMapModel` 消除原地改 Proto、`MapThumbnailRenderer` LRU 加租约/引用计数、`Helpers_Text` 非抛错格式化降级。
> - `0D-6c`（轻量跨仓）：`Users_Utils` 前后端校验对齐与表单 Proxy `silentErrorToast` 透传、`/api/bootstrap` `minClientVersion`/`protocolVersion` + 重连刷新 + 游客 `SilentLogin` 自动重登兜底、服务端 `getUserStatistics()` TTL 缓存 + HTTP 压缩/安全头/`UseForwardedHeaders`/WS Origin 与连接上限（可选同步拆分 `ErrorText.{0,1,2}.json`）。
> - `npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react`：启动 React-First 最小壳与垂直切片迁移。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（6 项）

基于 `TinyWarsClientInVite` 当前源码核实（基线 `81271dcd`），在启动 React-First 壳层与 Egret 棋盘 / 361 个未迁移旧面板混跑前，存在以下 6 项实测缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **`UiBridges_LegacyRuntime` 缺少 Core 侧统一旧面板懒打开/关闭/查询门面，且 `PanelOpenDataMap` 缺少首批高频入口面板** | [LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts#L16-L23) 仅暴露 `startLegacyApp` / `install` / `uninstallForTest` / `getInstalledMode` / `ensureLegacyEmbeddedReady`；[PanelOpenDataMap.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOpenDataMap.ts#L24-L153) 仅收录 **98 项**（`GamePanels_Dict` 共 **361 项**） | 后续 React 组件在打开未迁移旧弹窗时被迫散写 `import("../internalLegacy.ts")`，无法统一确保 `legacy` chunk 与 `"hybrid"` 模式就绪，也缺少首批大厅/用户/社交/战局高频入口的强类型约束。 |
| 2 | **`NavigationOverlayCoordinator` 在 `BlockStore.isBlocked` 时无条件释放 `InputGate`** | [NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts#L146-L154) 对所有 `blockSnapshot.isBlocked === true` 一律返回 `shouldHoldInputGate: false` | 当 Block 由 React 渲染（`legacyBlockOrderSeq <= 0`）或旧 `CommonBlockPanel` 处于打开动画 pending 期时，底层键鼠、滚轮与战局快捷键会穿透遮罩触发。 |
| 3 | **混跑 Z-index 静态写死且缺少旧面板 pending 抬升信号** | [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L19-L44)、[DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts#L17-L24) 将 `.egret-player` 固定在 `z-index: 0`（低于 `#tw-ui-root: 20`）；[CanvasSurfaceBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/CanvasSurfaceBridge.ts#L7-L25) 无 `hasPendingLegacyOverlay` / `shouldElevateCanvas`；[GamePanels/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L258-L334) 在 `open()` 动画期未同步抬升状态 | React 战局 HUD 或页面会遮住旧弹窗与全屏 `MapPreview` 并截胡点击；若仅抬升 `.egret-player` 而不联动抬升 `#TextInputContainer (10)` 与 `#TransparentTouchLayer (15)`，旧弹窗内的移动输入卡片与剪贴板手势层又会被 Canvas 压住。 |
| 4 | **`LegacyUiShell` `"hybrid"` 模式缺少 `screenAdapterMode` 自动切换与战局镜头保护** | [LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L69-L140) 仅管理 `"legacy-ui-hybrid"` 渲染租约；[StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts#L30-L76) 全局共享单一 `screenAdapterMode`；[BoardHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/BoardHost.ts#L420-L463) 无镜头快照/还原 API | React-First 战局运行于 `"viewport"`（`1 stage unit ≈ 1 CSS px`）时，打开按 `960×540` 逻辑坐标设计的旧 `.exml` 面板会导致桌面缩小约一半、手机窄屏裁切溢出；来回切 `"legacyScaled"` → `"viewport"` 若不保存/还原镜头，背景棋盘可能因边界夹紧而偏移。 |
| 5 | **`Main.ts` 缺少 Vite 8 `vite:preloadError` 兜底，且 `internal-modules.test.mjs` 锁死动态导入白名单** | [Main.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/Main.ts#L1-L115) 未监听 `vite:preloadError`；[internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs#L431-L458) 中 `ALLOWED_MAIN_DYNAMIC_IMPORTS` 仅允许 3 个 barrel | 无 URL 路由 SPA 页签常驻时间长，发版后旧哈希 chunk 404 时启动期不能自动自愈、运行期缺少统一的刷新引导；接入 React 入口 `./react/*.ts(x)` 时会被现有动态导入守卫直接拦截。 |
| 6 | **`index.html` 缺少针对未来 Tailwind CSS Preflight 的保护样式** | [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L19-L250) 中 `.egret-player canvas`、`#outLoadingLayer a.clickme`、`#outLoadingLayer button` 与 `.tw-mobile-input-*` 未声明防重置规则 | 引入 Tailwind Preflight 后，`canvas { display: block; max-width: 100%; }`、`button` 默认边框/背景清零、`a { text-decoration: none; }` 等规则可能破坏 Egret 尺寸换算、启动重试按钮与输入卡片视觉。 |

> [!NOTE]
> **关于 `stageScale` 保留结论**：实测 [StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts#L126-L173) 表明，即便将 `stageScale` 固定死为 `100`，`"viewport"` 与 `"legacyScaled"` 的逻辑坐标系在 `1920×1080`（`1920` vs `960`）与 `390×844`（`390` vs `960`）下依然相差 2 倍以上——**根本矛盾来自 499 份旧 `.exml` 硬编码的 `960×540` 坐标**，而非 `stageScale`。因此 `0E-4c1` 刻意保留 `stageScale`（代码已标 `@deprecated`），留待彻底移除 `internalLegacy.ts` 时一并清理，避免无收益波及 `LocalSettingsStore`/`CrossTabSync`/`UserSetStageScalePanel` 及 6+ 份既有单测。

### 1.2 已锁定决策表（2026-12-30，`1A / 2A / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：Core 侧旧面板懒打开门面与 `PanelOpenDataMap`** | **方案 A** | 在 `LegacyRuntimeHandle` 与 `UiBridges_LegacyRuntime` 补齐强类型 `openLegacyPanel(KnownPanelId, ...)` + `openLegacyPanelUnsafe(string, unknown?)` + `closeLegacyPanel(string)` + `checkIsLegacyPanelOpen(string)`；`open*` 自动单飞确保 `legacy` chunk 与嵌入式就绪（若已是 `"full"` 则保持 `"full"` 不降级）；`close*` / `checkIs*` 在未加载 chunk 时**零下载**直接返回 `false`；同时将首批 **36 个**高频大厅/用户/社交/战局入口面板补入 `KnownPanelOpenDataMap`（`98 → 134`）。 |
| **决策 2：`BlockStore` `InputGate` 语义与混跑 Z-index 策略** | **方案 A** | `NavigationOverlayCoordinator` Priority `0b` 在 `blockSnapshot.isBlocked` 下改为 `shouldHoldInputGate: legacyBlockOrderSeq <= 0`（React Block 或旧 `CommonBlockPanel` pending 期锁死键鼠/滚轮；旧 `CommonBlockPanel` 挂稳后释放以保留 `_scrContent` 滚屏）。`CanvasSurfaceBridge` 新增 `hasPendingLegacyOverlay` 与派生 `shouldElevateCanvas`；`DomHost` + `index.html` 在 `shouldElevateCanvas === true` 时同步将 `.egret-player` 抬升至 `25`、`#TextInputContainer` 抬升至 `26`、`#TransparentTouchLayer` 抬升至 `27`（高于 `#tw-ui-root: 20`，低于 `#tw-modal-root: 30`），归零即复位；旧面板 `open()` pending 期纳入抬升防首帧遮挡。 |
| **决策 3：混跑期 `screenAdapterMode` 切换策略** | **方案 A** | 保留 `stageScale` 不动。`LegacyUiShell` `"hybrid"` 模式（新增 `manageScreenAdapterMode?: boolean`，`"hybrid"` 默认 `true`、`"full"` 默认 `false`）在 `activeLegacyPanelCount` `0 → >0` 时保存当前模式、调用 `Stages_BoardHost.captureCameraSnapshot()`、应用 `LocalData_Storage.getStageScale()` 并切至 `"legacyScaled"`；归零（`>0 → 0`）时自动恢复原模式并调用 `Stages_BoardHost.restoreCameraSnapshot()`。 |
| **决策 4：`vite:preloadError` 兜底、Preflight 保护与 `Main.ts` 守卫** | **方案 A** | **分阶段 `vite:preloadError` 策略**：启动期（`#outLoadingLayer` 仍在）在 `sessionStorage` 30s 防循环冷却锁内 `event.preventDefault()` + 自动 `location.reload()` 一次（冷却内回退既有 Retry 按钮）；运行期**不**强刷、**不** `preventDefault()`（保留动态 `import()` reject 与 `ClientErrorReporter` 上报），单次防重弹双语可取消刷新确认框。`index.html` 补充防 Tailwind Preflight 保护样式；`tests/internal-modules.test.mjs` 放行 `Main.ts` 动态导入 `./react/*.ts(x)`。 |
| **决策 5：验收深度与本次交付边界** | **方案 A（仅落盘文档）** | 本轮仅创建本文档，不改源码。后续实施阶段执行完整测试矩阵（9 份扩展/适配单测）+ AST/Barrel 守卫 + `npm run check` / `npm run build` + `dist/` 依赖图校验 + 真实 Chrome（`chrome-devtools-local` MCP）4 场景 E2E（覆盖 `vite dev` 与 `vite preview`）。 |

### 1.3 明确非目标与红线

- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm 包，不新增 `src/react/**`。
- **零** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json`、`.exml`、`AllSkins.json`、`default.res.json` 改动。
- **零**三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）导出清单与顺序改动。
- **严格保持** `AppSessions_DomainReadModelRegistry` 注册清单为 **`84` 项**，客户端 Push 监听器严格保持 **`23` 文件 / `97` 条唯一 Push**，`CommonBlockPanel` AST 白名单严格保持 **`8` 个文件**，`LegacyUiShell.ts` 保持 **零** `Stages_BoardRuntime` 与 **零** `Ui_Utils_UiSizerHelpers` AST 引用。
- **严禁** `DomHost` 触碰 `.egret-player` 的 `style.display`（必须继续用 `visibility: hidden` + `pointer-events: none`，避免 `0×0` 布局早退）。
- **不移除** `stageScale` 相关代码与设置面板；**不涉及** `0E-4c2` 或 `0D-6c` 中的任何事项。
- **不修改** 根 `README.md`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件精确审计表、Tri-barrel/TDZ 核验与架构/时序图

### 2.1 受影响文件精确审计表（100% 单仓 `TinyWarsClientInVite`）

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 修改 Core | 5 | [src/uiBridges/PanelOpenDataMap.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOpenDataMap.ts) | 新增 Core 纯类型 `DamageCalculatorData`；扩充 36 个高频入口面板映射（`98 → 134`） |
| | | [src/uiBridges/LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts) | `LegacyShellInstallOptions` 增 `manageScreenAdapterMode?`；`LegacyRuntimeHandle` 增 `openPanelById`/`closePanelById`/`checkIsPanelOpenById`；导出 `openLegacyPanel`、`openLegacyPanelUnsafe`、`closeLegacyPanel`、`checkIsLegacyPanelOpen` |
| | | [src/uiBridges/CanvasSurfaceBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/CanvasSurfaceBridge.ts) | 快照新增 `hasPendingLegacyOverlay` 与派生 `shouldElevateCanvas`；新增 `setPendingLegacyOverlay()`；`LegacyPanelStateUpdate` 增可选 `hasPendingLegacyOverlay?` |
| | | [src/appSessions/NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts) | Priority `0b` 的 `shouldHoldInputGate` 改为 `legacyBlockOrderSeq <= 0` |
| | | [src/stages/DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts) | `DOM_Z_INDEX` 新增 `canvasOverlay(25)` / `legacyInputOverlay(26)` / `legacyTouchOverlay(27)`；`DomHostElementLike.style` 增可选 `zIndex?`；新增 `applyCanvasElevation()` 并联动 `_syncCanvasSurface` / 卸载 / `resetForTest` |
| 修改 Board | 1 | [src/stages/BoardHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/BoardHost.ts) | 新增导出 `BoardCameraSnapshot`、`captureCameraSnapshot()`、`restoreCameraSnapshot()` |
| 修改 Legacy | 2 | [src/gamePanels/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts) | 新增 `_pendingLegacyElevationCount`（仅计非 `Bottom` 且非 yield-exempt 面板）；在 `addUiChild` 前递增、`addRunningPanel` 回调内（先于 `_syncLegacyPanelReport`）递减，`finally` 兜底；同步上报 `setPendingLegacyOverlay` |
| | | [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts) | 实现 `openPanelById` / `closePanelById` / `checkIsPanelOpenById`；`"hybrid"` 模式接入 `manageScreenAdapterMode` 自动切换 `"legacyScaled"` / 还原原模式及 `BoardHost` 镜头快照/还原 |
| 修改 入口/HTML | 2 | [src/Main.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/Main.ts) | 注册分阶段 `vite:preloadError` 监听（启动期 30s 防循环锁自动重载一次；运行期不强刷、不吞 reject、单次防重双语确认框） |
| | | [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html) | `:root` 增 `--tw-z-canvas-overlay: 25`、`--tw-z-legacy-input-overlay: 26`、`--tw-z-legacy-touch-overlay: 27`；补充 `.egret-player canvas`、`#outLoadingLayer`、`.tw-mobile-input-*` 防 Tailwind Preflight 冲垮样式 |
| 扩展/适配测试 | 9 | [tests/panel-open-data-map.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/panel-open-data-map.test.mjs)<br>[tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs)<br>[tests/navigation-overlay-coordinator.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/navigation-overlay-coordinator.test.mjs)<br>[tests/canvas-surface-bridge.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/canvas-surface-bridge.test.mjs)<br>[tests/dom-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs)<br>[tests/board-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-host.test.mjs)<br>[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs)<br>[tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs)<br>[tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | 详见 §7.1 测试矩阵 |

> [!NOTE]
> 三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）**零改动**；`src/stages/StageManager.ts`、`src/stages/EgretHost.ts`、`src/stages/BoardRuntime.ts`、`src/appSessions/BlockStore.ts` **零改动**。

### 2.2 Tri-barrel 导出顺序、零 TDZ 与既有守卫核验

以下相关导出行号已在仓内实测确认：

- [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts)：
  - L10：`export * as UiBridges_PanelOpenDataMap from "./uiBridges/PanelOpenDataMap.ts";`
  - L14：`export * as UiBridges_LegacyRuntime from "./uiBridges/LegacyRuntime.ts";`
  - L17：`export * as UiBridges_CanvasSurfaceBridge from "./uiBridges/CanvasSurfaceBridge.ts";`
  - L18：`export * as AppSessions_BlockStore from "./appSessions/BlockStore.ts";`
  - L391：`export * as AppSessions_NavigationOverlayCoordinator from "./appSessions/NavigationOverlayCoordinator.ts";`
  - L498：`export * as Stages_DomHost from "./stages/DomHost.ts";`
- [src/internalBoard.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalBoard.ts)：
  - L16：`export * as Stages_EgretHost from "./stages/EgretHost.ts";`
  - L28：`export * as Stages_StageManager from "./stages/StageManager.ts";`
  - L29：`export * as Stages_BoardHost from "./stages/BoardHost.ts";`

**零 TDZ 保证**：
- `PanelOpenDataMap.ts`（L10）全部为 `import type` 与纯 TS interface/type，编译期完全擦除，零运行时依赖。
- `LegacyRuntime.ts`（L14）仅对 `UiBridges_PanelOpenDataMap` 使用 `import type`，`AppSessions_ClientErrorReporter` 仍在异步 `catch` 内惰性调用，零前向运行时依赖。
- `LegacyUiShell.ts`（`internalLegacy.ts`）引用 `Stages_BoardHost`、`Stages_StageManager`、`Stages_EgretHost`、`GamePanels_Dict`、`GamePanels_Manager` 均仅在函数体内运行时调用，**不**引用 `Stages_BoardRuntime` 或 `Ui_Utils_UiSizerHelpers`，严格通过 [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs#L1549-L1685) 两项既有零白名单 AST 守卫。

### 2.3 目标架构拓扑图与混跑全生命周期时序图

```mermaid
flowchart TD
    subgraph Entry["入口与宿主 HTML"]
        MAIN["src/Main.ts\n(vite:preloadError 分阶段兜底)"]
        HTML["index.html\n(--tw-z-* 变量 + Preflight 保护)"]
    end

    subgraph Core["Core 层 (src/internal.ts)"]
        PODM["UiBridges_PanelOpenDataMap\n(98 -> 134 强类型面板)"]
        LR["UiBridges_LegacyRuntime\n(openLegacyPanel / Unsafe / close / checkIsOpen)"]
        CSB["UiBridges_CanvasSurfaceBridge\n(hasPendingLegacyOverlay + shouldElevateCanvas)"]
        NOC["NavigationOverlayCoordinator\n(Block: legacyBlockOrderSeq <= 0 持 InputGate)"]
        DH["Stages_DomHost\n(动态抬升 25/26/27 & 复位 0/10/15)"]
        BS["AppSessions_BlockStore"]
    end

    subgraph Board["Board 层 (src/internalBoard.ts)"]
        BH["Stages_BoardHost\n(captureCameraSnapshot / restoreCameraSnapshot)"]
        SM["Stages_StageManager\n(viewport <-> legacyScaled)"]
        EH["Stages_EgretHost"]
    end

    subgraph Legacy["Legacy 层 (src/internalLegacy.ts)"]
        LUS["UiBridges_LegacyUiShell\n(open/close/checkById + hybrid 模式切换)"]
        GM["GamePanels_Manager\n(_pendingLegacyOpenCount + _pendingLegacyElevationCount)"]
    end

    MAIN -.->|"动态 import ./internal.ts / ./react/*"| LR
    LR -.->|"type only"| PODM
    LR -->|"单飞懒加载 + ensureLegacyEmbeddedReady"| LUS
    LUS --> GM
    LUS --> BH
    LUS --> SM
    LUS --> EH
    GM -->|"setPendingLegacyOverlay / setActiveLegacyPanelState"| CSB
    CSB -->|"shouldElevateCanvas"| DH
    HTML -.->|"CSS 保护 & 变量"| DH
    BS --> NOC
    CSB --> NOC
```

```mermaid
sequenceDiagram
    participant React as "未来 React War HUD (viewport, z:20)"
    participant LR as "UiBridges_LegacyRuntime"
    participant LUS as "LegacyUiShell (hybrid)"
    participant BH as "Stages_BoardHost"
    participant GM as "GamePanels_Manager"
    participant CSB as "CanvasSurfaceBridge"
    participant DH as "Stages_DomHost"

    React->>LR: "openLegacyPanel('BwTileDetailPanel', { tile, callbackForAddUnit: null })"
    LR->>LR: "ensureLegacyLoaded() -> 懒拉 legacy-*.js"
    LR->>LUS: "getInstalledMode() !== 'full' -> ensureLegacyEmbeddedReady()"
    LUS->>LUS: "install({ mode: 'hybrid', manageScreenAdapterMode: true })"
    LR->>LUS: "openPanelById('BwTileDetailPanel', openData)"
    LUS->>GM: "openPanel(dict.BwTileDetailPanel, openData)"
    GM->>GM: "_pendingLegacyOpenCount 0->1\n_pendingLegacyElevationCount 0->1"
    GM->>CSB: "setPendingLegacyOverlay(true) -> shouldElevateCanvas=true"
    CSB-->>DH: "applyCanvasElevation(true)\n.egret-player=25, Input=26, Touch=27"
    GM-->>LUS: "activeLegacyPanelCount 0->1"
    LUS->>BH: "captureCameraSnapshot() (记录 war/transform/x/y/scale)"
    LUS->>LUS: "applyStageScale() + setScreenAdapterMode('legacyScaled')\n+ acquireRenderLease('legacy-ui-hybrid')"
    GM->>GM: "addRunningPanel() 内先减 pending 再 _syncLegacyPanelReport()\n(shouldElevateCanvas 连续保持 true, 零 1 帧抖动)"
    Note over React,DH: "旧弹窗运行期: React HUD(20) 被半透明遮罩覆盖不闪烁;\n#tw-modal-root(30) 仍在上方, 支持 React->Legacy->React"
    GM->>GM: "closePanel() 完成 -> removeUiChild -> delete running"
    GM->>CSB: "setActiveLegacyPanelState([]) -> shouldElevateCanvas=false"
    CSB-->>DH: "applyCanvasElevation(false) (复位 z-index)"
    GM-->>LUS: "activeLegacyPanelCount 1->0"
    LUS->>LUS: "释放租约 + setScreenAdapterMode('viewport')"
    LUS->>BH: "restoreCameraSnapshot(savedCamera) -> 视角误差归零"
```

---

## 3. 改造项 1：Core 侧旧面板懒打开门面与 `PanelOpenDataMap` 扩充（决策 1A）

### 3.1 [src/uiBridges/PanelOpenDataMap.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOpenDataMap.ts)

1. 新增 `import type`（全部位于 `src/internal.ts` 内，零 Board/Legacy 引用）：
   - `AuxiliaryTypes_AuxiliaryTypes`
   - `AuxiliaryTypes_CoStatisticsFilter`
   - `AuxiliaryTypes_DamageCalculatorPlayerData`
   - `ExpressionParsers_Enums`
   - `GameConfigs_GameConfig`
   - `MapEditor_Models_MeWar`
   - `Tiles_Tile`
   - `Units_Unit`
2. 导出 Core 纯数据结构（替代 [CommonDamageCalculatorPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonDamageCalculatorPanel.ts) 内未导出的局部 `CalculatorData`）：
   ```ts
   export interface DamageCalculatorData {
       gameConfig   : GameConfigs_GameConfig.GameConfig;
       weatherType  : number;
       attackerData : AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData;
       defenderData : AuxiliaryTypes_DamageCalculatorPlayerData.DamageCalculatorPlayerData;
   }
   ```
3. 在 `KnownPanelOpenDataMap` 中追加 **36 个**已核实精确 `OpenData` 的高频入口面板（总数 **`98 → 134`**）：

   **大厅 / 用户 / 社交 / 工具（20 项）**：

   | `panelId` | `OpenData` 类型（已核实） |
   | :--- | :--- |
   | `UserSettingsPanel` | `void` |
   | `UserOnlineUsersPanel` | `void` |
   | `UserWarHistoryPanel` | `{ userId : number; historyType : AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType }` |
   | `UserMpwStatisticsPanel` | `{ userId : number }` |
   | `MailPanel` | `void` |
   | `ChangeLogPanel` | `void` |
   | `CommonServerStatusPanel` | `void` |
   | `CommonCoListPanel` | `{ war : BaseWar_Model_War.War; playerIndex : number }` |
   | `CommonCoStatisticsPanel` | `{ filter : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_CoStatisticsFilter.CoStatisticsFilter>; usePreviousFilter : boolean }` |
   | `CommonDamageCalculatorPanel` | `{ war : BaseWar_Model_War.War \| null; data : DamageCalculatorData \| null; needReviseWeaponType : boolean }` |
   | `CommonDamageChartPanel` | `{ gameConfig : GameConfigs_GameConfig.GameConfig }` |
   | `CommonTileChartPanel` | `{ gameConfig : GameConfigs_GameConfig.GameConfig }` |
   | `CommonGameChartPanel` | `Record<string, never>`（对应源 `{}`） |
   | `CommonTutorialPanel` | `void` |
   | `CommonChangeVersionPanel` | `void` |
   | `CommonApiPanel` | `{ contextType : ExpressionParsers_Enums.ContextType }` |
   | `MmMainMenuPanel` | `void` |
   | `LbMrwListPanel` | `void` |
   | `LbSpmOverallListPanel` | `void` |
   | `SoundsSettingsPanel` | `void`（对应 `Sounds_Panels_SettingsPanel`，已在 `Dict.ts:631` 核实） |

   **战局菜单与局内高频弹窗（16 项）**：

   | `panelId` | `OpenData` 类型（已核实） |
   | :--- | :--- |
   | `MpwWarMenuPanel` | `{ war : MultiPlayerWar_Model_MpwWar.MpwWar }` |
   | `MpwWarAdvancedMenuPanel` | `{ war : MultiPlayerWar_Model_MpwWar.MpwWar }` |
   | `SpwWarMenuPanel` | `{ war : SinglePlayerWars_War.War }` |
   | `SpwWarAdvancedMenuPanel` | `{ war : SinglePlayerWars_War.War }` |
   | `RwWarMenuPanel` | `{ war : ReplayWar_Model_RwWar.RwWar }` |
   | `HrwWarMenuPanel` | `{ war : HalfwayReplayWar_Model_HrwWar.HrwWar }` |
   | `MeWarMenuPanel` | `{ war : MapEditor_Models_MeWar.MeWar }` |
   | `BwWarInfoPanel` | `{ war : BaseWar_Model_War.War }` |
   | `BwWarExtraInfoPanel` | `{ war : BaseWar_Model_War.War }` |
   | `BwTileDetailPanel` | `{ tile : Tiles_Tile.Tile; callbackForAddUnit : (() => void) \| null }` |
   | `BwUnitDetailPanel` | `{ unit : Units_Unit.Unit; canDelete : boolean }` |
   | `BwUnitListPanel` | `{ war : BaseWar_Model_War.War; callbackForMoveCursor : (unit: Units_Unit.Unit) => void; callbackForSelectUnit : (unit: Units_Unit.Unit) => void }` |
   | `BwBoardTransformPanel` | `{ war : BaseWar_Model_War.War }` |
   | `BwTaskObjectivePanel` | `{ war : BaseWar_Model_War.War }` |
   | `BwMarkGridPanel` | `{ war : BaseWar_Model_War.War }` |
   | `WeMainPanel` | `{ war : MapEditor_Models_MeWar.MeWar }` |

### 3.2 [src/uiBridges/LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts)

1. 顶部增加 `import type { UiBridges_PanelOpenDataMap } from "../internal.ts";`（零运行时依赖）。
2. `LegacyShellInstallOptions` 新增：
   ```ts
   readonly manageScreenAdapterMode? : boolean;
   ```
3. `LegacyRuntimeHandle` 新增 3 个底层面板操作：
   ```ts
   readonly openPanelById        : (panelId: string, openData: unknown) => Promise<boolean>;
   readonly closePanelById       : (panelId: string) => Promise<boolean>;
   readonly checkIsPanelOpenById : (panelId: string) => boolean;
   ```
4. 新增 4 个 Core 门面函数（统一使用 `[void] extends [...]` 防止 `Options | void` 联合类型被分发破坏）：
   ```ts
   type OpenLegacyPanelArgs<K extends UiBridges_PanelOpenDataMap.KnownPanelId> =
       [void] extends [UiBridges_PanelOpenDataMap.PanelOpenData<K>]
           ? [openData?: UiBridges_PanelOpenDataMap.PanelOpenData<K>]
           : [openData: UiBridges_PanelOpenDataMap.PanelOpenData<K>];

   export async function openLegacyPanel<K extends UiBridges_PanelOpenDataMap.KnownPanelId>(
       panelId : K,
       ...args : OpenLegacyPanelArgs<K>
   ): Promise<boolean> {
       return openLegacyPanelUnsafe(panelId, args[0]);
   }

   export async function openLegacyPanelUnsafe(
       panelId  : string,
       openData?: unknown,
   ): Promise<boolean> {
       if ((typeof panelId !== "string") || (panelId.length === 0)) {
           return false;
       }
       const handle = await ensureLegacyLoaded();
       if (handle.getInstalledMode() !== "full") {
           await handle.ensureLegacyEmbeddedReady();
       }
       return handle.openPanelById(panelId, openData);
   }

   export async function closeLegacyPanel(panelId: string): Promise<boolean> {
       if ((typeof panelId !== "string") || (panelId.length === 0)) {
           return false;
       }
       const handle = getHandle();
       if (handle == null) {
           return false; // 零下载保证：未加载 legacy chunk 绝不触发 ensureLegacyLoaded()
       }
       return handle.closePanelById(panelId);
   }

   export function checkIsLegacyPanelOpen(panelId: string): boolean {
       if ((typeof panelId !== "string") || (panelId.length === 0)) {
           return false;
       }
       const handle = getHandle();
       if (handle == null) {
           return false; // 零下载保证
       }
       return handle.checkIsPanelOpenById(panelId);
   }
   ```
   > **提示**：`openLegacyPanel("LobbyPanel")` 可省略第 2 参；`openLegacyPanel("RlwRunSummaryPanel")` 与 `openLegacyPanel("RlwRunSummaryPanel", { isLeaderboardEligible: true })` 均可编译通过；`openLegacyPanel("UserPanel", { userId: 123 })` 严格校验参数。

### 3.3 [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)

新增辅助查找与 3 个实现函数，并挂入 `createLegacyRuntimeHandle()`：

```ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous lookup by dynamic panelId
function _getPanelConfigById(panelId: string): GamePanels_Types.PanelConfig<any> | null {
    if (!panelId) {
        return null;
    }
    const dict = GamePanels_Dict.getDict() as Record<string, GamePanels_Types.PanelConfig<unknown> | undefined>;
    return Object.prototype.hasOwnProperty.call(dict, panelId)
        ? (dict[panelId] ?? null)
        : null;
}

export async function openPanelById(panelId: string, openData: unknown): Promise<boolean> {
    const config = _getPanelConfigById(panelId);
    if (config == null) {
        Logger.warn(`LegacyUiShell.openPanelById() unknown panelId: ${panelId}`);
        return false;
    }
    if (!Stages_EgretHost.isBooted()) {
        await Stages_EgretHost.ensureLegacyUiReady();
    }
    await GamePanels_Manager.openPanel(config, openData);
    return true;
}

export async function closePanelById(panelId: string): Promise<boolean> {
    const config = _getPanelConfigById(panelId);
    if (config == null) {
        Logger.warn(`LegacyUiShell.closePanelById() unknown panelId: ${panelId}`);
        return false;
    }
    await GamePanels_Manager.closePanel(config);
    return true;
}

export function checkIsPanelOpenById(panelId: string): boolean {
    const config = _getPanelConfigById(panelId);
    return config != null && GamePanels_Manager.checkIsPanelOpen(config);
}
```

- `Object.prototype.hasOwnProperty.call(dict, panelId)` 防止 `"toString"` / `"__proto__"` 等原型键误命中；未知 `panelId` 安全 `Logger.warn` 并返回 `false`，不 throw。
- `LegacyUiShell` 内 `openPanelById` 对直接调用方也做 `!Stages_EgretHost.isBooted()` 防御（经 `openLegacyPanel` 门面调用时已完成 `ensureLegacyEmbeddedReady()` 快路径）。

---

## 4. 改造项 2：`BlockStore` `InputGate` 修复与混跑动态 Z-index 抬升（决策 2A）

### 4.1 [src/appSessions/NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts#L145-L154)

将 Priority `0b` 的 `shouldHoldInputGate` 改为条件判断：

```ts
    // Priority 0b: Active Block supersedes normal modals and MapPreview.
    // Hold InputGate when Block is rendered by React or while legacy CommonBlockPanel is still pending;
    // release once legacy CommonBlockPanel is mounted so its inner scroll container stays usable.
    if (blockSnapshot.isBlocked) {
        return Object.freeze({
            yieldReactOverlaysBelowSeq : yieldReactOverlaysBelowSeq,
            shouldHoldInputGate        : legacyBlockOrderSeq <= 0,
            hasActiveFloatingUi        : hasActiveFloatingUi,
            activeTopTarget            : Object.freeze({ kind : "block" as const }),
            canDismissMapPreview       : canDismissMapPreview,
        });
    }
```

### 4.2 [src/uiBridges/CanvasSurfaceBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/CanvasSurfaceBridge.ts)

1. `CanvasSurfaceSnapshot` 新增两字段：
   - `readonly hasPendingLegacyOverlay : boolean;`（初值 `false`）
   - `readonly shouldElevateCanvas     : boolean;`（初值 `false`）
2. 派生函数：
   ```ts
   function _computeShouldElevateCanvas(
       isMapPreviewActive             : boolean,
       hasPendingLegacyOverlay        : boolean,
       activeLegacyForegroundPanelIds : readonly string[],
       activeLegacyModalPanelIds      : readonly string[],
       legacyTopErrorOrderSeq         : number,
       legacyBlockOrderSeq            : number,
   ): boolean {
       return isMapPreviewActive
           || hasPendingLegacyOverlay
           || (activeLegacyForegroundPanelIds.length > 0)
           || (activeLegacyModalPanelIds.length > 0)
           || (legacyTopErrorOrderSeq > 0)
           || (legacyBlockOrderSeq > 0);
   }
   ```
   确保所有既有 setter（`setMapPreviewActive`、`setActiveLegacyForegroundPanelIds`、`setActiveLegacyModalPanelIds`、`setActiveLegacyPanelIds`、`setActiveLegacyPanelState`）均同步重算 `shouldElevateCanvas`。
3. `LegacyPanelStateUpdate` 新增可选 `readonly hasPendingLegacyOverlay? : boolean;`：
   - 在 `setActiveLegacyPanelState` 中，`const nextHasPending = params.hasPendingLegacyOverlay ?? prev.hasPendingLegacyOverlay;`（向后兼容未传该字段的所有旧调用方与单测）。
4. 新增独立导出 setter：
   ```ts
   export function setPendingLegacyOverlay(hasPending: boolean): CanvasSurfaceSnapshot {
       const nextValue = Boolean(hasPending);
       return _store.update((prev) => {
           if (prev.hasPendingLegacyOverlay === nextValue) {
               return prev;
           }
           return Object.freeze({
               ...prev,
               hasPendingLegacyOverlay : nextValue,
               shouldElevateCanvas     : _computeShouldElevateCanvas(
                   prev.isMapPreviewActive,
                   nextValue,
                   prev.activeLegacyForegroundPanelIds,
                   prev.activeLegacyModalPanelIds,
                   prev.legacyTopErrorOrderSeq,
                   prev.legacyBlockOrderSeq,
               ),
               revision : prev.revision + 1,
           });
       });
   }
   ```

### 4.3 [src/gamePanels/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts)

区分两套 pending 计数，防止 yield-exempt 面板（如 `BroadcastPanel`）误触发全屏 Canvas 抬升压住 React HUD：

- `_pendingLegacyOpenCount`（既有）：计入全部旧面板，驱动 `LegacyUiShell` 的 `"legacy-ui-hybrid"` 渲染租约。
- `_pendingLegacyElevationCount`（新增）：仅计入 `config.layer !== Graphics_Constants.DisplayLayerId.Bottom && (!(config.panelId && _yieldExemptPanelIdSet.has(config.panelId)))` 的旧面板，驱动 `CanvasSurfaceBridge.setPendingLegacyOverlay`。

精确同步规则：
1. 新增 helper `_shouldElevateForPendingPanel(config): boolean` 与 `_syncPendingLegacyOverlay()`（调用 `UiBridges_CanvasSurfaceBridge.setPendingLegacyOverlay?.(_pendingLegacyElevationCount > 0)`——可选链兼容极简测试 stub）。
2. 在 `openViaCachedPanel`（[L258](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L258)）与 `openViaCreatePanel`（[L297](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L297)）的 `addUiChild` 之前：
   - 递增 `_pendingLegacyOpenCount` 并通知；
   - 若 `_shouldElevateForPendingPanel(config)` 为 `true`，同步记录 `didCountElevation = true`、递增 `_pendingLegacyElevationCount` 并调用 `_syncPendingLegacyOverlay()`；
   - 在 `releasePending()` 回调内（由 `addRunningPanel` 在 `_runningEntryDict.set(...)` 之后、`_syncLegacyPanelReport()` **之前**执行）递减 `_pendingLegacyOpenCount` 与（若 `didCountElevation`）`_pendingLegacyElevationCount`；
   - **`_syncLegacyPanelReport()` 显式传 `hasPendingLegacyOverlay: _pendingLegacyElevationCount > 0`**，确保 pending → running 过渡期 `shouldElevateCanvas` 连续保持 `true`、**零 1 帧回落闪烁**；
   - `finally` 兜底：若 `open()`/`applyOpenData()` 抛错且 `!hasReleasedPending`，调用 `releasePending()` 并执行 `_notifyActiveLegacyPanelCountIfChanged()` 与 `_syncPendingLegacyOverlay()`。
3. 在 `clearLegacyForegroundPanelReport()` 中同步归零 `hasPendingLegacyOverlay: false`（仅复位上报状态，保留真实 `_pendingLegacyElevationCount` 或按测试预期传 `hasPendingLegacyOverlay: _pendingLegacyElevationCount > 0`；推荐使用 `hasPendingLegacyOverlay: _pendingLegacyElevationCount > 0` 防止清豁免期间有在途打开导致错乱，而在正常卸载测试中无在途打开时即为 `false`）。

### 4.4 [src/stages/DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts) 与 [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html)

#### （1）`DOM_Z_INDEX` 与 `:root` CSS 变量同步

| 层级常量 / CSS 变量 | 数值 | 作用 |
| :--- | :-: | :--- |
| `canvas` / `--tw-z-canvas` | `0` | 正常态（纯战局 Board + React HUD 在上） |
| `legacyInput` / `--tw-z-legacy-input` | `10` | 正常态传统文本输入层 |
| `legacyTouch` / `--tw-z-legacy-touch` | `15` | 正常态传统剪贴板手势层 |
| `uiRoot` / `--tw-z-ui-root` | `20` | React 主页面与战局 HUD |
| `canvasOverlay` / `--tw-z-canvas-overlay` | **`25`** | 抬升态（存在旧前景/旧模态/旧 Block/旧 Top 错误/MapPreview/pending 时） |
| `legacyInputOverlay` / `--tw-z-legacy-input-overlay` | **`26`** | 抬升态传统文本输入层（始终高于抬升后的 Canvas） |
| `legacyTouchOverlay` / `--tw-z-legacy-touch-overlay` | **`27`** | 抬升态传统剪贴板手势层（始终高于抬升后的 Canvas 与输入层） |
| `modalRoot` / `--tw-z-modal-root` | `30` | React 模态/Confirm/Toast/新开 overlay（始终高于旧模态，支撑 `React → Legacy → React`） |
| `loading` / `--tw-z-loading` | `10000` | 启动 Loading 遮罩 |

#### （2）`DomHost.ts` 精确实现

- `DomHostElementLike` 的 `style` 新增可选 `zIndex?: string;`（严禁触碰 `style.display`）。
- 新增导出：
  ```ts
  export function applyCanvasElevation(isElevated: boolean): void {
      const normalized = Boolean(isElevated);
      const container  = _runtimeAdapter.getEgretContainer();
      if (container != null) {
          const next = normalized ? String(DOM_Z_INDEX.canvasOverlay) : "";
          if (container.style.zIndex !== next) {
              container.style.zIndex = next;
          }
      }
      const textInput = _runtimeAdapter.getTextInputContainer();
      if (textInput != null) {
          const next = normalized ? String(DOM_Z_INDEX.legacyInputOverlay) : "";
          if (textInput.style.zIndex !== next) {
              textInput.style.zIndex = next;
          }
      }
      const touchLayer = _runtimeAdapter.getTransparentTouchLayer();
      if (touchLayer != null) {
          const next = normalized ? String(DOM_Z_INDEX.legacyTouchOverlay) : "";
          if (touchLayer.style.zIndex !== next) {
              touchLayer.style.zIndex = next;
          }
      }
  }
  ```
- `_syncCanvasSurface(snapshot)` 同时调用 `applyCanvasVisibility(snapshot.isCanvasActive)` 与 `applyCanvasElevation(Boolean(snapshot.shouldElevateCanvas))`（`Boolean(...)` 兼容既有手写 fake snapshot 缺省该字段的旧测试）。
- `install()` 卸载闭包与 `resetForTest()` 中对称调用 `applyCanvasElevation(false)`。

#### （3）5 种混跑叠加矩阵核验

| 场景 | `shouldElevateCanvas` | 层级栈（由低到高） | 交互结果 |
| :--- | :-: | :--- | :--- |
| 纯战局 Board + React HUD | `false` | Canvas(0) < `#tw-ui-root`(20) < `#tw-modal-root`(30) | React HUD 可点击、无遮挡，空白处穿透至棋盘 |
| React HUD + 打开旧弹窗（含 pending 期） | `true` | `#tw-ui-root`(20) < Canvas(25) < `#tw-modal-root`(30) | React HUD 保留在遮罩下方不闪烁；旧弹窗置顶可点击 |
| `React 模态 → 旧模态 → 新 React 模态` | `true` | R1(30, CSS 让位隐藏) < 旧模态(25) < R2(30, 可见持 InputGate) | 严格按 `orderSeq` 叠放与 `Escape`/返回键消费 |
| 旧弹窗内输入文字 / 触发剪贴板手势 | `true` | Canvas(25) < Input(26) < Touch(27) < `#tw-modal-root`(30) | 输入卡片与手势层始终压在抬升后的旧弹窗上方 |
| 全旧栈（`full` 模式） | 随旧面板自动切换 | 无 React 节点占 `#tw-ui-root`；Input/Touch 相对 Canvas 顺序恒正确 | 与现行体验 100% 一致 |

---

## 5. 改造项 3：`LegacyUiShell` `"hybrid"` 模式 `screenAdapterMode` 动态切换与 `BoardHost` 镜头保护（决策 3A）

### 5.1 [src/stages/BoardHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/BoardHost.ts)

新增导出类型与函数：

```ts
export interface BoardCameraSnapshot {
    readonly war          : BaseWar_Model_War.War;
    readonly transformId  : Geometries_Constants.BoardViewTransformId;
    readonly contentScale : number;
    readonly contentX     : number;
    readonly contentY     : number;
    readonly stageWidth   : number;
    readonly stageHeight  : number;
}

export function captureCameraSnapshot(): BoardCameraSnapshot | null {
    if ((_mountedWar == null) || (_mountedWarView == null)) {
        return null;
    }
    const state = _mountedWarView.getCameraState();
    return Object.freeze({
        war          : _mountedWar,
        transformId  : state.transformId,
        contentScale : state.contentScale,
        contentX     : state.contentX,
        contentY     : state.contentY,
        stageWidth   : state.stageWidth,
        stageHeight  : state.stageHeight,
    });
}

export function restoreCameraSnapshot(snapshot: BoardCameraSnapshot | null): boolean {
    if (
        (snapshot == null)
        || (_mountedWar !== snapshot.war)
        || (_mountedWarView == null)
        || (_mountedWarView.getBoardViewTransformId() !== snapshot.transformId)
    ) {
        return false;
    }
    const container = _mountedWarView.getFieldContainer();
    if (container == null) {
        return false;
    }
    container.setContentScale(snapshot.contentScale, true);
    container.setContentX(snapshot.contentX, true);
    container.setContentY(snapshot.contentY, true);
    UiBridges_BoardCameraBridge.notifyCameraChanged();
    _syncHoveredGridFromCurrentMouse();
    return true;
}
```

> **安全边界**：若玩家在旧弹窗（例如 `BwBoardTransformPanel`）内旋转/翻转了棋盘，或弹窗期间切换了战局，`_mountedWar !== snapshot.war` 或 `transformId !== snapshot.transformId` 会安全返回 `false`，绝不把过期的旧镜头强写到新战局或新旋转朝向上。注意顺序必须先 `setContentScale` 再 `setContentX`/`setContentY`（确保边界夹紧按恢复后的缩放倍率计算）。

### 5.2 [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)

1. 新增导入：`Stages_BoardHost`、`Stages_StageManager`（均在 `internalLegacy.ts` 导出范围内，不触犯任何 AST 守卫）。
2. 新增模块状态：
   - `_shouldManageScreenAdapterMode = false`
   - `_savedHybridScreenAdapterMode: Stages_StageManager.ScreenAdapterMode | null = null`
   - `_savedHybridCameraSnapshot: Stages_BoardHost.BoardCameraSnapshot | null = null`
3. `install(options)`：
   - `const shouldManageScreenAdapterMode = options?.manageScreenAdapterMode ?? (!isFull);`
   - 存入 `_shouldManageScreenAdapterMode`。
4. 将原 `_syncHybridRenderLease(activeLegacyPanelCount)` 升级为 `_syncHybridRuntimeState(activeLegacyPanelCount)`：
   ```ts
   function _restoreHybridScreenAdapterMode(): void {
       const savedMode   = _savedHybridScreenAdapterMode;
       const savedCamera = _savedHybridCameraSnapshot;
       _savedHybridScreenAdapterMode = null;
       _savedHybridCameraSnapshot    = null;
       if (savedMode == null) {
           return;
       }
       Stages_EgretHost.setScreenAdapterMode(savedMode);
       Stages_BoardHost.restoreCameraSnapshot(savedCamera);
   }

   function _syncHybridRuntimeState(activeLegacyPanelCount: number): void {
       if (activeLegacyPanelCount > 0) {
           if (_shouldManageScreenAdapterMode && (_savedHybridScreenAdapterMode == null)) {
               const currentMode = Stages_StageManager.getScreenAdapterMode();
               if (currentMode !== "legacyScaled") {
                   _savedHybridScreenAdapterMode = currentMode;
                   _savedHybridCameraSnapshot    = Stages_BoardHost.captureCameraSnapshot();
                   Stages_EgretHost.applyStageScale(LocalData_Storage.getStageScale());
                   Stages_EgretHost.setScreenAdapterMode("legacyScaled");
               }
           }
           if (_releaseRenderLease == null) {
               _releaseRenderLease = Stages_EgretHost.acquireRenderLease("legacy-ui-hybrid");
           }
           return;
       }

       const releaseRenderLease = _releaseRenderLease;
       _releaseRenderLease = null;
       releaseRenderLease?.();
       _restoreHybridScreenAdapterMode();
   }
   ```
5. `uninstallForTest()`：在释放租约后调用 `_restoreHybridScreenAdapterMode()` 并重置 `_shouldManageScreenAdapterMode = false`。
6. **并发多旧面板安全**：当已打开第 1 个旧面板（`_savedHybridScreenAdapterMode` 已非空）再打开第 2 个旧面板时，**不会**二次覆盖保存态；必须等到两个旧面板**全部关闭**（`activeLegacyPanelCount === 0`）才恢复原 `"viewport"` 模式与战局镜头。

---

## 6. 改造项 4：`Main.ts` `vite:preloadError` 分阶段兜底、`index.html` Preflight 保护与守卫放宽（决策 4A）

### 6.1 [src/Main.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/Main.ts)

1. 新增常量与模块状态：
   ```ts
   const PRELOAD_RELOAD_STORAGE_KEY = "tw:vite-preload-reload-ts";
   const PRELOAD_RELOAD_COOLDOWN_MS = 30_000;

   let _loadedCore: CoreBarrel | null = null;
   let _hasShownRuntimePreloadPrompt = false;
   let _preloadListenerInstalled = false;
   ```
2. `sessionStorage` 安全读写 helper（隐私模式 / 禁存 / 非浏览器环境绝不抛错）：
   - `_canTriggerStartupPreloadReload(nowMs: number): boolean`：读取 `window.sessionStorage?.getItem(PRELOAD_RELOAD_STORAGE_KEY)`，解析为有限正整数 `lastTs`；仅当 `lastTs` 无效或 `(nowMs - lastTs) >= PRELOAD_RELOAD_COOLDOWN_MS` 时返回 `true`。
   - `_markStartupPreloadReload(nowMs: number): boolean`：尝试 `window.sessionStorage?.setItem(PRELOAD_RELOAD_STORAGE_KEY, String(nowMs))`，成功返回 `true`，失败返回 `false`（**写入失败时不自动刷新，防止无冷却无限刷新死循环！**）。
3. `_handleVitePreloadError(event: Event)`:
   ```ts
   function _handleVitePreloadError(event: Event): void {
       const isStartupPhase = document.getElementById("outLoadingLayer") != null;
       if (isStartupPhase) {
           const nowMs = Date.now();
           if (_canTriggerStartupPreloadReload(nowMs) && _markStartupPreloadReload(nowMs)) {
               event.preventDefault();
               window.location.reload();
           }
           return;
       }

       // 运行期严禁 event.preventDefault()，确保动态 import() 正常 reject 并由
       // BoardViewFactory / LegacyRuntime 写入 error 状态及上报 ClientErrorReporter。
       if (_hasShownRuntimePreloadPrompt || (_loadedCore == null)) {
           return;
       }
       _hasShownRuntimePreloadPrompt = true;
       _loadedCore.UiBridges_AppUiBridge.showConfirm({
           getTitle        : () => "Update Available / 发现新版本",
           getContent      : () => "New version assets are available. Refresh this page to continue?\n检测到新版本资源，是否刷新页面以继续？",
           showButtonClose : true,
           callback        : () => {
               window.location.reload();
           },
       });
   }
   ```
4. 在入口初始化时幂等注册 `if (!_preloadListenerInstalled && typeof window !== "undefined") { _preloadListenerInstalled = true; window.addEventListener("vite:preloadError", _handleVitePreloadError); }`；在 `_loadCore()` 成功后写入 `_loadedCore = core;`。
5. **硬红线复核**：Stage 1 仍保持零业务依赖、零 `window.CLIENT_VERSION` / `window.GAME_VERSION` 读取、零 `Lang_TextType` 引用（运行期弹窗采用双语直写，与 [DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts#L166-L171) WebGL 兜底保持完全一致）。

### 6.2 [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html) 样式增强

1. `:root` 新增：
   ```css
   --tw-z-canvas-overlay: 25;
   --tw-z-legacy-input-overlay: 26;
   --tw-z-legacy-touch-overlay: 27;
   ```
2. 追加防 Tailwind Preflight 冲垮规则（置入 `<style>` 内，未来接入 `@import "tailwindcss";` 时保持与传统层兼容）：
   ```css
   .egret-player canvas {
     display: block;
     max-width: none;
     max-height: none;
     box-sizing: content-box;
   }

   #outLoadingLayer a.clickme {
     color: burlywood;
     text-decoration: underline;
   }

   #outLoadingLayer button {
     padding: 4px 12px;
     border: 1px solid #8fb3f0;
     border-radius: 4px;
     background: #4b6fa8;
     color: #ffffff;
     cursor: pointer;
     font: inherit;
   }

   .tw-mobile-input-field,
   .tw-mobile-input-confirm-btn {
     appearance: none;
     -webkit-appearance: none;
   }
   ```
   *(注：未来在引入 Tailwind v4 CSS 文件时，可进一步确认这些传统宿主选择器位于 unlayered 样式中，优先级高于 `@layer base` 的 Preflight。)*

### 6.3 [tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs#L431-L458)

将 `Main.ts` 的动态导入检查抽离为可复用的纯函数 `validateMainDynamicImportSpecifier(specifier)`（方便同时对正负合成用例做单测）：

```js
const REQUIRED_MAIN_DYNAMIC_IMPORTS = new Set([
    "./internal.ts",
    "./internalBoard.ts",
    "./internalLegacy.ts",
]);
const OPTIONAL_MAIN_REACT_ENTRY_REGEX = /^\.\/react\/.+\.(?:ts|tsx)$/;

function isAllowedMainDynamicImport(specifier) {
    if (REQUIRED_MAIN_DYNAMIC_IMPORTS.has(specifier)) {
        return true;
    }
    return OPTIONAL_MAIN_REACT_ENTRY_REGEX.test(specifier)
        && !specifier.includes("..")
        && !specifier.includes("\\");
}
```

- 仍然严格禁止 `Main.ts` 静态导入任何 barrel 或代码模块。
- 仍然断言 3 个必需 barrel 动态导入全部存在。
- 放行 `./react/mountApp.tsx`、`./react/entry/bootstrap.ts` 等入口；拒绝 `./react/../internalBoard.ts`、`./stages/DomHost.ts`、`./react/foo.js`、`../react/mountApp.tsx` 等绕过路径。

---

## 7. 测试矩阵、常见踩坑清单与分阶段实施 / 真机 E2E 验收计划

### 7.1 受影响测试矩阵（9 份）

| 测试文件 | 覆盖 / 适配内容 |
| :--- | :--- |
| [tests/panel-open-data-map.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/panel-open-data-map.test.mjs) | 断言数量由 `98` 更新为 **`134`**；新增 36 项面板与 `GamePanels_Dict` 对齐检查；补充 `UserSettingsPanel`、`UserWarHistoryPanel`、`CommonDamageCalculatorPanel`、`BwTileDetailPanel`、`BwUnitListPanel`、`SoundsSettingsPanel` 等正负 TS 类型诊断用例，并验证 `openLegacyPanel` 重载（含 `RlwRunSummaryPanel` 可选参数与 `CommonDamageCalculatorPanel` 错参拦截） |
| [tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs) | ① `openLegacyPanel` / `openLegacyPanelUnsafe`：自动触发 `ensureLegacyLoaded` + 非 `"full"` 时调 `ensureLegacyEmbeddedReady`、已 `"full"` 不降级、未知 `panelId` 返回 `false`；② `closeLegacyPanel` / `checkIsLegacyPanelOpen`：未加载 handle 时**零调用 loader** 直接返回 `false`；③ `GamePanels_Manager`：`_pendingLegacyElevationCount` 对非 `Bottom`/非 exempt 面板在 `addUiChild` 前置 `true`、pending → running 过渡期连续保持 `true`、动画抛错 `finally` 归零、yield-exempt 面板不抬升；④ `LegacyUiShell` `"hybrid"` 模式：`0→1` 保存原 `"viewport"`、快照镜头、调 `applyStageScale` 并切 `"legacyScaled"`；`1→2` 不覆盖保存态；`2→1` 仍保持 `"legacyScaled"`；`1→0` 恢复原模式并调 `restoreCameraSnapshot`；`manageScreenAdapterMode: false` 跳过切换；`uninstallForTest()` 对称还原 |
| [tests/navigation-overlay-coordinator.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/navigation-overlay-coordinator.test.mjs#L423-L450) | 适配原有 L431–446 断言：仅有 `BlockStore.acquireBlock()`（`legacyBlockOrderSeq === 0`）时 **`isModalBlockerHeld() === true`**（锁定 `InputGate`）；当 `legacyBlockOrderSeq > 0`（旧 `CommonBlockPanel` 已挂稳）时 **`isModalBlockerHeld() === false`**（释放 `InputGate` 保留滚屏） |
| [tests/canvas-surface-bridge.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/canvas-surface-bridge.test.mjs) | 断言初始 `hasPendingLegacyOverlay === false` / `shouldElevateCanvas === false`；覆盖 `setPendingLegacyOverlay`、`setMapPreviewActive`、`setActiveLegacyPanelState`（含缺省 `hasPendingLegacyOverlay` 向后兼容）及 6 种条件组合的 `shouldElevateCanvas` 矩阵与 `resetForTest()` |
| [tests/dom-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs) | 断言 `DOM_Z_INDEX` 新常量、`applyCanvasElevation(true/false)` 同步设置与清空 `.egret-player (25)` / `#TextInputContainer (26)` / `#TransparentTouchLayer (27)`、`_syncCanvasSurface` 联动、卸载与 `resetForTest()` 自动复位、全程零触碰 `style.display` |
| [tests/board-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-host.test.mjs) | 新增 `captureCameraSnapshot` / `restoreCameraSnapshot` 覆盖：未挂载返回 `null`、正常保存并按 `scale → x → y` 还原且触发 `notifyCameraChanged`、战局切换失效返 `false`、`transformId` 变动失效返 `false` |
| [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs) | 适配 `LegacyUiShell` harness 补充 `Stages_BoardHost` / `Stages_StageManager` stub；扩展 `Main.ts` VM 用例覆盖 `vite:preloadError`：① 启动期无冷却记录时写时间戳 + `preventDefault()` + `reload()`；② 30s 冷却内不 `preventDefault()` 不 `reload()`，回退既有 Retry；③ `sessionStorage.setItem` 抛错时不自动 `reload()`（防死循环）；④ 运行期（无 `#outLoadingLayer`）不 `preventDefault()`、保留原 reject、单次防重调 `showConfirm` |
| [tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs) | 放行 `Main.ts` 动态导入 `./react/*.ts(x)` 并增补正/负合成测试用例（拒绝 `./react/../internalBoard.ts`、`./stages/DomHost.ts`、`./react/a.js`） |
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | 确认 `LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` 零白名单 AST 守卫通过；验证 `PanelOpenDataMap.ts` 零 Board/Legacy 依赖 |

### 7.2 常见踩坑清单（8 条）

1. **`RlwRunSummaryPanel` 等 `Options | void` 联合类型的 TS 条件分发陷阱**：若写 `T extends void ? [x?: void] : [x: T]`，`UiBridges_AppUiBridge.RlwRunSummaryOptions | void` 会被分发成 `[x?: void] | [x: RlwRunSummaryOptions]`，导致 IDE 参数提示别扭甚至校验出错。**必须**用非分发元组写法 `[void] extends [T] ? [openData?: T] : [openData: T]`。
2. **`CommonDamageCalculatorPanel` 类型泄漏陷阱**：源面板中 `CalculatorData` 未导出，**严禁**在 `PanelOpenDataMap.ts` 从 Legacy 面板 `import type`，必须在 `PanelOpenDataMap.ts` 内定义为仅依赖 Core 命名空间的 `DamageCalculatorData`。
3. **pending → running 过渡期 1 帧 Z-index 抖动**：`GamePanels_Manager` 在 `addRunningPanel()` 中若先调 `_syncPendingLegacyOverlay()`（置 `false`）再调 `_syncLegacyPanelReport()`（置 `true`），会造成 Canvas 在动画结束瞬间掉回 `z-index: 0` 一帧再弹回 `25`。必须在 `releasePending()` 后紧接 `_syncLegacyPanelReport()` 单次原子提交。
4. **旧面板 `open()` 异常或 yield-exempt 面板的 pending 泄漏**：`didCountElevation` 必须在 `addUiChild` 前捕获快照并由 `releasePending()` 在 `finally` 兜底递减，防止 `open()`/`applyOpenData()` 抛错导致页面永久停留在 Canvas 抬升态。
5. **旋转/切局后盲目还原镜头**：玩家在打开 `BwBoardTransformPanel` 旋转棋盘后关闭面板时，`restoreCameraSnapshot` 若不校验 `transformId` 与 `war` 引用，会把旋转前的旧坐标强写到新朝向把棋盘甩出视野。
6. **`sessionStorage` 禁用环境导致无限刷新死循环**：隐私模式或受限 WebView 下 `sessionStorage.setItem` 可能抛 `QuotaExceededError`/`SecurityError`。必须先确认时间戳成功写入后才允许 `window.location.reload()`。
7. **运行期 `vite:preloadError` 吞错**：运行期若错误调用了 `event.preventDefault()`，Vite 不会 reject 原动态 `import()`，`BoardViewFactory` / `LegacyRuntime` 将无法写入 `error` 状态，也丢失 `ClientErrorReporter` 的 `"boardChunk"` / `"legacyChunk"` 上报。
8. **`DomHost` 仍严禁修改 `style.display`**：所有隐藏与层级切换继续严格限定在 `visibility` / `pointerEvents` / `zIndex`；`createNoDisplayContainer()` 测试代理会拦截任何对 `style.display` 的写入。

### 7.3 分阶段实施顺序与验收计划

- **Phase 1：Core 契约与静态保护**
  - 修改 `PanelOpenDataMap.ts`、`LegacyRuntime.ts`、`CanvasSurfaceBridge.ts`、`NavigationOverlayCoordinator.ts`、`DomHost.ts`、`index.html`。
  - 门禁：`npm run check`。
- **Phase 2：Board 镜头快照、Legacy 门面与入口兜底**
  - 修改 `BoardHost.ts`、`GamePanels/Manager.ts`、`LegacyUiShell.ts`、`Main.ts`。
  - 门禁：`npm run check`。
- **Phase 3：测试与守卫全量对齐**
  - 按 §7.1 更新全部 9 份测试文件。
  - 门禁：`npm run test` 全量通过 + `npm run build` + `dist/` 依赖图校验（确认 `dist/index.html` 与 `dist/assets/index-*.js` 的 `core` 加载分支零预载 `board-*.js` / `legacy-*.js`）。
- **Phase 4：真实 Chrome（`chrome-devtools-local` MCP）4 场景 E2E 验收（覆盖 `vite dev` 与 `vite preview`）**
  1. **完整启动回归**：登录 → 大厅 → 进入战局 → 打开/关闭旧弹窗（含输入类弹窗验证输入卡片未被 Canvas 压住），控制台零 error / 零 pageerror。
  2. **混跑 Z-index、Block 与 Preflight 模拟验证**：注入测试 overlay（`z-index: 20` 模拟 `#tw-ui-root`）与简化 Preflight 样式规则（`canvas { max-width: 100%; height: auto }`、`button { background: transparent; border: 0 }`），验证 `shouldElevateCanvas` 下 `.egret-player (25)` / `#TextInputContainer (26)` / `#TransparentTouchLayer (27)` 精准抬升与复位，且 `.egret-player canvas` 尺寸与指针坐标零畸变。
  3. **`"viewport"` ↔ `"legacyScaled"` 与镜头还原验证**：切至 `"viewport"` 缩放并平移棋盘，记录 `getCameraState()`，打开/关闭旧弹窗验证切回 `"viewport"` 后 `contentX` / `contentY` / `contentScale` 与快照完全一致。
  4. **`vite:preloadError` 双阶段与 `dist/` 产物校验**：在有 `#outLoadingLayer` 与无 `#outLoadingLayer` 状态下分别派发 `new Event("vite:preloadError", { cancelable: true })`，确认启动期写入 30s 冷却键并在冷却内不再重载、运行期不 `preventDefault()` 且单次防重弹双语确认框。

---

## 8. 验收结果记录（2026-12-30）

- **单仓提交基线（零 `TinyWarsGameServerCs` / `TinyWarsExternals` / `CommonProto.proto` / 根 `README.md` 改动）**：
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：
    - `f5725497`：设计与实施文档落盘。
    - `a339fbeb`：Phase 1（`PanelOpenDataMap` `98 → 134`、`LegacyRuntime` Core 门面、`LegacyUiShell` 底层面板 lookup、`CanvasSurfaceBridge` `hasPendingLegacyOverlay`/`shouldElevateCanvas`、`NavigationOverlayCoordinator` `Block` 条件 `InputGate`、`DomHost` 动态抬升 `25/26/27`、`index.html` CSS 变量与 Preflight 保护样式）。
    - `f08d46fe`：Phase 2（`BoardHost` 镜头快照/还原、`GamePanels/Manager` `_pendingLegacyElevationCount`、`LegacyUiShell` `"hybrid"` `screenAdapterMode` 自动切换与还原、`Main.ts` 分阶段 `vite:preloadError` 兜底）。
    - `82e98c1d`：Phase 3（放宽 `Main.ts` `./react/*.ts(x)` 动态导入守卫、新增 `dist/` preload 依赖图守卫与 Phase 1–2 测试矩阵补齐）。
    - 本次 Phase 4：修复真实 Chrome 场景 3 捕获的 `BoardHost.restoreCameraSnapshot()` 过期容器边界夹紧 bug（`UiSizerHelpers.flushAutoSizer()`）、补强回归单测，并回写本验收记录。
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`c1e2cc05`（工作区干净）。
  - `TinyWarsExternals`（`refactor_for_ui`）：`bb8e78ed2`（工作区干净）。
- **Phase 4 真实浏览器联调捕获并修复的问题（1 项）**：
  - **`BoardHost.restoreCameraSnapshot()` 在 `UiSizerHelpers` 异步应用新尺寸前被旧 `legacyScaled` 容器边界夹紧（`vite dev` 场景 3 捕获）**：`LegacyUiShell._restoreHybridScreenAdapterMode()` 调用 `Stages_EgretHost.setScreenAdapterMode("viewport")` 后立即同步执行 `Stages_BoardHost.restoreCameraSnapshot(savedCamera)`，但 `StageManager._onStageResize()` 仅将 `WarView` 入队至 `UiSizerHelpers.AutoSizerInfoDict`（延迟至下一 `Timer_TimerModel` tick），此时 `fieldContainer.getUnscaledWidth()/Height()` 仍停留在旧 `legacyScaled` 尺寸（桌面 `960×540`、竖屏移动 `960×2078`）。实测桌面 `1280×720` `minZoom`（`contentScale ≈ 1.4806`）出现首帧 `contentX: 284.67 → 200 → 284.67`（`dx = 84.6667`）；竖屏移动 `390×844` `minZoom`（`contentScale ≈ 0.4083`）则会因旧 `960×2078` 的 `minScale ≈ 1.375` 而被永久放大钳制且无法自行缩小回原倍率。
  - **修复方案**：在 [UiSizerHelpers.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/utils/UiSizerHelpers.ts) 导出 `flushAutoSizer()`（直调既有 `applyAutoSizerInfoDict()`）；在 [BoardHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/BoardHost.ts) 的 `restoreCameraSnapshot()` 通过全部守卫检查后、`container.setContentScale(snapshot.contentScale, true)` 之前调用 `_runtimeAdapter.flushAutoSizer?.()`；在 [board-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-host.test.mjs) 补充 `flushAutoSizer` 调用顺序/拒绝路径断言以及桌面 `1280×720` 与移动 `390×844` 过期容器边界回归测试（`LegacyUiShell.ts` 保持零 `Ui_Utils_UiSizerHelpers` 引用）。
- **Phase 4 终态自动化验证（修复后代码，`TinyWarsClientInVite`）**：
  - `npx eslint src/uiBridges/PanelOpenDataMap.ts src/uiBridges/LegacyRuntime.ts src/uiBridges/CanvasSurfaceBridge.ts src/appSessions/NavigationOverlayCoordinator.ts src/stages/DomHost.ts src/stages/BoardHost.ts src/ui/utils/UiSizerHelpers.ts src/gamePanels/Manager.ts src/uiBridges/LegacyUiShell.ts src/Main.ts`：exit `0`（`0` 错误，`0` 警告）。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` 错误）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`15.55s`）。
  - 定向 12 文件测试与 AST 守卫（`panel-open-data-map`、`legacy-runtime`、`navigation-overlay-coordinator`、`canvas-surface-bridge`、`dom-host`、`board-host`、`app-core-bootstrap`、`internal-modules`、`infra-egret-boundary`、`constant-map-inlining`、`domain-read-models-lifecycle`、`ws-rpc-manager`）：exit `0`，**134 / 134** 通过（`78.21s`）。关键红线：`KnownPanelOpenDataMap` = **`134`** 项、`DomainReadModelRegistry` = **`84`** 项（79 ReadResources / 4 list stores / 1 controller）、客户端 Push 监听 = **`23` 文件 / `97` 条唯一消息**、`CommonBlockPanel` = **`8` 文件**白名单、`LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers`、`PanelOpenDataMap.ts` 零 Board/Legacy 依赖、`dist/` preload 依赖图守卫通过。
  - 全量 `npm test`：exit `0`，**1033 / 1033** 通过（`0` 失败，`0` 取消，`0` 跳过，`192.62s`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3233` modules，Vite `2.57s`）；产物：`rolldown-runtime-XKyaHtl9.js` `726 B`（gz `0.42 kB`）、`index-DQCBMSaB.js` `5,095 B`（gz `2.34 kB`）、`board-8MK6WH0R.js` `512,349 B`（gz `137.46 kB`）、`legacy-CXbuM6Vb.js` `2,711,602 B`（gz `408.37 kB`）、`core-Bq-wr8-u.js` `4,989,520 B`（gz `741.78 kB`）、`AllSkins-BTNAzpvL.json` `1,777,549 B`（gz `100.60 kB`）。
  - `dist/` 产物静态校验：`dist/index.html` 含 `--tw-z-canvas-overlay:25`、`--tw-z-legacy-input-overlay:26`、`--tw-z-legacy-touch-overlay:27`、`.egret-player canvas`、`#outLoadingLayer a.clickme`、`#outLoadingLayer button`、`.tw-mobile-input-field`，且零 `board-*.js` / `legacy-*.js` 预载；`dist/assets/index-DQCBMSaB.js` 中 `core` 动态导入分支 `__vite__mapDeps([0,1])` 仅预载 `core-Bq-wr8-u.js` 与 `rolldown-runtime-XKyaHtl9.js`。
- **Phase 4 真实 Chrome（`chrome-devtools-local` MCP）4 场景 E2E**（本地 `Twgs.MainServer` `DevelopmentA` `http://127.0.0.1:4000` + MySQL `3306`；隔离上下文 + 单游客账号 `1000040` 内存复用，零源码改动、零 DB 存档写入、零 Token/密码落盘）：
  - **`vite dev`（`http://127.0.0.1:5175/`）**：
    1. **场景 1（完整启动回归 + Core 门面 + 输入层抬升）**：登录 → 大厅 → 地图 `1`（`20×15`）无存档 `SinglePlayerWar` 均正常；`openLegacyPanelUnsafe("NonExistentPanelId")` 返回 `false`；`openLegacyPanel("BwWarInfoPanel")` / `checkIsLegacyPanelOpen` / `closeLegacyPanel` 均符合预期；`CommonInputPanel` 聚焦后计算样式 `zIndex` 为 `.egret-player: "25"` / `#TextInputContainer: "26"` / `#TransparentTouchLayer: "27"`，`elementFromPoint` 命中 `#TextInputContainer` 内 `<input>`（未穿透/未被 Canvas 覆盖），输入 `"hello-fixed"` 正常同步，截图确认，`0` console error / `0` pageerror。
    2. **场景 2（混跑 Z-index、`Block` `InputGate` 与 Preflight 模拟）**：切至 `"hybrid"` 模式后注入 `#e2e-hud-probe`（`#tw-ui-root: 20`）与简化 Preflight 规则：`.egret-player canvas` 保持 `maxWidth: "none"`、`maxHeight: "none"`、`boxSizing: "content-box"`，画布尺寸（`1280×720`）与指针坐标 `gridBefore === gridAfter` 零畸变；打开 `BwWarInfoPanel` 期间 `CanvasSurfaceBridge` 过渡记录为 `[{e:true,p:true,fg:0},{e:true,p:false,fg:1}]`（零 `true → false → true` 抖动），`zIndex` 抬升至 `25/26/27`、`elementFromPoint` 依次命中 `#e2e-hud-probe (20)` → `CANVAS (25)` → `#e2e-modal-probe (30)` → 关闭复位 `0/10/15`；`BlockStore`：`CommonBlockPanel` override（React Block，`seq: 0`）持有 `InputGate`（`isModalBlockerHeld: true, isPointerBlocked: true`），旧 `CommonBlockPanel` pending 期持有 `InputGate`、挂稳后（`seq: 29`）释放（`hold: false`）并保持抬升（`egretZ: "25"`）、关闭后归零（`hold: false, elevated: false, egretZ: "0"`），截图确认，`0` console error / `0` pageerror。
    3. **场景 3（`"viewport"` ↔ `"legacyScaled"` 切换与镜头快照/还原，修复后复验）**：桌面 `1280×720` 全部 5 组位姿（`midZoom`、`topLeft`、`bottomRight`、`maxZoom: 8`、`minZoom: 1.4806`）关闭旧弹窗后均为 `fieldImmediate: {w:1280,h:720}`、`diffImmediate: {dx:0,dy:0,dScale:0,exactMatch:true}`、`diffAfter4: exactMatch: true`；并发双弹窗（`BwWarInfoPanel` + `SpwWarMenuPanel`）关闭其一仍保持 `"legacyScaled"`；旋转棋盘安全守卫 `transformId: 0 → 1 → 1` 不回滚。竖屏移动 `390×844` `minZoom`：`before {x:97,y:398.5,scale:0.408333}` → `during {x:150,y:841.5,scale:1.375,stage:960×2078}` → `immediate {x:97,y:398.5,scale:0.408333,field:390×844}`，`diffImmediate` 与 `diffAfter4` 均为 `exactMatch: true`，截图确认，`0` console error / `0` pageerror。
    4. **场景 4（`vite:preloadError` 双阶段与启动页 Preflight 保护）**：启动期 `#outLoadingLayer` 下 `a.clickme` 保持 `underline`、按钮保持 `rgb(75, 111, 168)` 与 `1px solid` 边框；首次派发 `ev1`：`defaultPrevented: true`、写入 `tw:vite-preload-reload-ts` 并真实触发页面重载；冷却期内（`#outLoadingLayer` 存在）派发 `ev2`：`defaultPrevented: false`、时间戳不变且无二次重载；运行期（无 `#outLoadingLayer`）派发 `ev3`：`defaultPrevented: false`、弹出双语 `CommonConfirmPanel`（`"Update Available / 发现新版本"`，`showButtonClose: true`，截图确认）；关闭后派发 `ev4`：`defaultPrevented: false` 且不重弹（单次防重），`0` console error / `0` pageerror。
  - **`vite preview`（`http://127.0.0.1:4173/`，终态生产包 `core-Bq-wr8-u.js` / `board-8MK6WH0R.js` / `legacy-CXbuM6Vb.js`）**：
    1. **场景 1**：登录 → 大厅 → `SinglePlayerWar`（`20×15`）及 Core 门面全部通过；`CommonInputPanel` 聚焦后 `zIndex: 25/26/27`、`elementFromPoint` 命中 `<input>`、输入 `"hello-prod"` 正常，`0` console error / `0` pageerror。
    2. **场景 2**：Preflight 保护（`.egret-player canvas` `maxWidth: "none"`/`maxHeight: "none"`/`boxSizing: "content-box"`、`rectEqual: true`、`gridEqual: true`、`.tw-mobile-input-confirm-btn` 保留背景与边框）、过渡 `[{e:true,p:true,fg:0},{e:true,p:false,fg:1}]`（`dipped: false`）、层级 `0/10/15` ↔ `25/26/27`、`#e2e-hud-probe (20)` / `CANVAS (25)` / `#e2e-modal-probe (30)` 命中正确、`BlockStore` React override / legacy pending / legacy mounted（`seq: 31, hold: false, elevated: true, egretZ: "25"`）/ closed 全部对齐，`0` console error / `0` pageerror。
    3. **场景 3**：桌面 `1280×720` 全部 5 组位姿（`midZoom`、`topLeft`、`bottomRight`、`maxZoom`、`minZoom`）`fieldImmediate: {w:1280,h:720}`、`diffImmediate` 与 `diffAfter4` 均为 `{dx:0,dy:0,dScale:0,exactMatch:true}`，双弹窗并发保持 `"legacyScaled"`，旋转守卫 `0 → 1 → 1`；竖屏移动 `390×844` `minZoom` `before/immediate/after4` 均为 `{x:97,y:398.5,scale:0.408333}`（`fieldImmediate: {w:390,h:844}`），`exactMatch: true`，截图确认，`0` console error / `0` pageerror。
    4. **场景 4**：启动期 `#outLoadingLayer` 下 `a.clickme` 与 `button` Preflight 保护正常；`ev1` `defaultPrevented: true` 并真实触发重载；冷却期内（`#outLoadingLayer` 存在、`hasLogoBg: true`、`elapsedMs: 21311`）`ev2` `defaultPrevented: false` 且时间戳不变；运行期 `ev3` `defaultPrevented: false` 弹出双语 `CommonConfirmPanel`（截图确认），关闭后 `ev4` `defaultPrevented: false` 且不重弹，`0` console error / `0` pageerror。
- **清理确认**：
  - 已登出全部临时会话并关闭全部临时 Chrome 标签页（仅保留预存标签页 `4`）；已停止 `Twgs.MainServer`、`vite dev`（`5175`）与 `vite preview`（`4173`）并确认 `4000` / `11111` / `30001` / `4173` / `5175` 全部释放。
  - 三仓无临时文件、未改动根 `README.md`，`TinyWarsGameServerCs` 与 `TinyWarsExternals` 工作区完全干净。
