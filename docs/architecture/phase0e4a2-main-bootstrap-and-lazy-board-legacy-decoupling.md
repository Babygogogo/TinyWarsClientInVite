# Phase 0E-4a2：`Main.ts` 两段式 Core-First 启动、`Board` / `Legacy` 按需懒加载与 `LegacyUiShell` 双模式解耦设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4a2**（将 `src/Main.ts` 演进为两段式 Core-First 入口、彻底剥离 `LegacyUiShell` 对 `Stages_BoardRuntime` 的越权安装/卸载、`UiBridges_BoardViewFactory` 状态化与 `"boardChunk"` 失败上报、新建独立过渡期 Core 模块 `UiBridges_LegacyRuntime`、为 `GamePanels_Manager` 增加 pending + running 旧面板活跃计数、为 `LegacyUiShell` 增加 `full` / `hybrid` 双模式与动态按需渲染租约、`Main.ts` 分段重试与去重上报、AST 守卫、`dist/` 物理分包依赖图校验，以及真实 Chrome 4 场景 E2E 验收）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-29 `/grill-me` 5 项核心决策已全部锁定（见 §1.2）；Phase 1～4 已全部实施、验证并记录验收结果（见 §7「Phase 4 验收结果记录」）。
>
> **前置阶段**：`0A`～`0E-4a1`、`0D-1`～`0D-5c` 已完成（Client `a5f9cf00` / Server `b4df44d3` / Externals `a62d5bd6e`）。
>
> **后续关联文档**：`0E-4b`（`Egret_Web` DOM/resize/lifecycle/touch 副作用净化、`"viewport"` 默认切换评估与 `SpriteManifest` 图集整图尺寸/订阅快照）、`0D-6a`（HTTP `/api/bootstrap` + `/api/config/{ver}.bin`）、`0D-6b`（多标签会话一致性与跨 Tab 同步）。

---

## 1. 背景、实测缺口审计、已锁定决策与非目标

### 1.1 已核实代码缺口（5 项）

基于 `src/`、`tests/` 与最新生产构建产物 `dist/assets/` 的源码核实，在迈向 React-First 启动（首屏零 `legacy-*.js`、零 `AllSkins.json`、进入战局/全屏预览才按需下载 `board-*.js`）前，存在以下 5 个结构性缺口：

| # | 缺口 | 实测证据位置 | 后果 |
| :-: | :--- | :--- | :--- |
| 1 | **`Main.ts` 仍直连 `internalLegacy.ts`，`dist/` 首屏强制预拉全部 4 个 chunk** | [src/Main.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/Main.ts#L8-L11) 直接 `await import("./internalLegacy.ts")` 并调用 `UiBridges_LegacyUiShell.startLegacyApp()`；最新产物 `dist/assets/index-WllEQ9ac.js` 中 `__vite__mapDeps([0,1,2,3])` 一次性预拉 `legacy-CNukqOGv.js`（2,607.4 KB）、`rolldown-runtime`、`core-CE0wY1in.js`（4,631.4 KB）与 `board-DJo7Tv1l.js`（456.2 KB） | 即使未来登录页与大厅全换成 React，首屏依然被迫绑定加载 `legacy`、`board` 与 `AllSkins.json`（1,735.9 KB）；且 `core-*.js` 自身未成为独立可先行引导的第一入口。 |
| 2 | **`BoardViewFactory.registerBoardLoader()` 全仓零调用，`LegacyUiShell` 越权常驻安装 `BoardRuntime`** | [BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts#L188-L235) 定义了 `registerBoardLoader` 与 `ensureBoardLoaded`，但全仓无任何注册调用方；[LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L14)、[L71](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L71)、[L92](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L92) 在启动时同步 `Stages_BoardRuntime.install()` 并在卸载时无条件 `uninstallForTest()` | `ensureBoardLoaded()` 在现行路径上永远走 `hasFactory() === true` 快路径，真实 `boardLoader` 从未经过运行态验证；且若未来 React 先安装了 `BoardRuntime`，按需加载/卸载 `LegacyUiShell` 会误拆棋盘宿主。 |
| 3 | **`BoardViewFactory` 缺失加载状态快照/订阅，且缺乏对称的 Core `LegacyLoader` 门面** | [BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts#L154-L235) 仅暴露命令式 `hasFactory()` / `ensureBoardLoaded()`，无 `status` / `subscribe` 也未在 loader 失败时自动调用 `AppSessions_ClientErrorReporter.reportBootstrapError`；同时 Core 层无任何 `LegacyLoader` 抽象 | 未来 React 组件无法通过 `useSyncExternalStore` 订阅 `board` / `legacy` 分包加载态与错误态，也无法在 `boardChunk` / `legacyChunk` 404 或弱网失败时获得统一线上遥测。 |
| 4 | **`LegacyUiShell` 无 `full`/`hybrid` 双模式，永久持有 `"legacy-ui-shell"` 渲染租约** | [LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L57-L76) 硬编码安装全部适配器并永久执行 `Stages_EgretHost.acquireRenderLease("legacy-ui-shell")`；[GamePanels/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L214-L294) 未暴露运行态旧面板活跃计数订阅；[DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts#L264) 未暴露 `isInstalled()` | 混跑期一旦打开任意 1 个未迁移的旧弹窗，即便关闭回到纯 React 页面，Egret 渲染循环与可见 Canvas 也会在整个会话中永久空转；且 `LegacyUiShell` 可能误覆盖/误卸载外部已安装的 `DomHost`。 |
| 5 | **`Main.ts` 早期失败无远程上报、无分段重试，且缺 `LegacyUiShell` 零 `BoardRuntime` 与 `dist/` 分包依赖图守卫** | [src/Main.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/Main.ts#L12-L27) 捕获失败后仅 `console.error` + 重试整条引导；[internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs#L412-L435) 锁死 `Main.ts` 必须动态导入 `./internalLegacy.ts`；全仓缺少对 `dist/assets/index-*.js` 的物理预载依赖图断言 | 玩家停留大厅后发版导致的 `boardChunk` / `legacyChunk` 404 处于遥测盲区；且未来 Vite/Rolldown 配置变动若把 `board`/`legacy` 悄悄拉入 `core` 预载列表，纯 AST 守卫无法发现。 |

> [!NOTE]
> 全仓已核验全部 `isNeedView = true` 与 `loadWar()` 调用点：5 条 `Helpers_GameFlow.goto*War` 与 `UiBridges_MapPreviewBridge.open()` 均已 `await UiBridges_BoardViewFactory.ensureBoardLoaded()`，登录页与大厅期没有任何路径依赖 `Stages_BoardRuntime`，因此具备将 `BoardRuntime` 100% 移交 `boardLoader` 按需安装的完整前提。

### 1.2 已锁定决策表（2026-12-29）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：`Main.ts` 启动拓扑与 Core-First 入口** | **方案 A（两段式 Core-First）** | `src/Main.ts` 同步设置 `#logoCon` 背景图后分两段加载：**Stage 1** 动态 `import("./internal.ts")` 拉取 Core；**Stage 2** 立即一次性注册 `boardLoader`（动态 `import("./internalBoard.ts")` → `Stages_BoardRuntime.install()`）与 `legacyLoader`（动态 `import("./internalLegacy.ts")` → `UiBridges_LegacyUiShell.createLegacyRuntimeHandle()`），随后启动当前默认的 Legacy 完整壳（`ensureLegacyLoaded()` → `startLegacyApp()`）。未来接入 React 只需替换 Stage 2 启动分支，Core 与两大 loader 零改动复用。 |
| **决策 2：`BoardLoader` / `BoardRuntime` 所有权与加载状态契约** | **方案 C（彻底解耦 + 状态化 + 上报）** | `LegacyUiShell.ts` **彻底移除** `Stages_BoardRuntime` 导入及 `install()` / `uninstallForTest()`；`Stages_BoardRuntime` 100% 归属 `boardLoader` 按需安装。`UiBridges_BoardViewFactory` 补齐只读状态快照（`BoardLoadStatus = "idle" \| "loading" \| "loaded" \| "error"`、`getSnapshot()`、`subscribe()`）并在 loader 同步抛错或异步 reject 时自动安全调用 `AppSessions_ClientErrorReporter?.reportBootstrapError?.("boardChunk", error)`。 |
| **决策 3：Core 侧 `LegacyLoader` 门面与 `LegacyUiShell` 双模式/动态渲染租约** | **方案 A（独立 `UiBridges_LegacyRuntime` + 动态租约）** | 新建纯 Core 过渡期模块 `src/uiBridges/LegacyRuntime.ts`（`src/internal.ts` L14 紧随 `UiBridges_BoardViewFactory` 之后，**不入** `DomainReadModelRegistry`），管理 `LegacyRuntimeHandle`、单飞 `ensureLegacyLoaded()`、只读状态快照与 `"legacyChunk"` 失败上报。`GamePanels_Manager` 新增 `getActiveLegacyPanelCount()` / `subscribeActiveLegacyPanelCount()`（计入 `_pendingLegacyOpenCount` + `entry.kind === "legacy"` 运行态条目）；`DomHost` 新增 `isInstalled()`；`LegacyUiShell` 支持 `"full"`（默认常驻 `"legacy-ui-shell"` 租约）与 `"hybrid"`（跳过非必要适配器 + 仅在活跃旧面板数 `> 0` 时动态持有 `"legacy-ui-hybrid"` 租约，归零即释放让 `EgretHost` 停帧、`DomHost` 隐藏画布）双模式，并新增 `ensureLegacyEmbeddedReady()` 与 `createLegacyRuntimeHandle()`。 |
| **决策 4：`Main.ts` 两阶段加载失败的错误上报与重试边界** | **方案 A（Stage 1 零依赖 + Stage 2 统一上报与分段重试）** | Stage 1（`import("./internal.ts")` 失败）保持极简零依赖 DOM 原地重试与 `console.error`，严守 `infra-egret-boundary.test.mjs` 对 `window.CLIENT_VERSION` / `window.GAME_VERSION` 的全局访问禁令、不复制 `GameVersions_Constants` URL 表。Stage 2（Core 就绪后）：`legacyChunk` 失败由 `LegacyRuntime` 上报，`startLegacyApp()` 未捕获异常由 `Main.ts` 补报 `reportBootstrapError("legacyShellStart", error)`（严防重复上报 `legacyChunk`）；Retry 通过 `Stages_DomHost.waitForLoadingRetry(...)`（无 DOM 时回退内联按钮）仅原地重试 Stage 2，不重复执行 Stage 1 或重注 loader。 |
| **决策 5：AST 守卫、`dist/` 分包依赖图校验、单测与真机 E2E** | **方案 A（全套守护 + 4 场景真机 E2E）** | 更新 `internal-modules.test.mjs` 的 `Main.ts` 三 Barrel 动态入口守卫；在 `infra-egret-boundary.test.mjs` 纳入 `UiBridges_LegacyRuntime`（零 Egret/Legacy）并新增零白名单 `LegacyUiShell` 禁止引用 `Stages_BoardRuntime` 的 AST 守卫（附正负合成用例）；新建 `tests/legacy-runtime.test.mjs`；扩展 `board-view-factory.test.mjs` 并适配 `app-core-bootstrap.test.mjs` / `dom-host.test.mjs`；执行 `dist/` 物理分包依赖图校验（可集成测试或构建脚本）；完成真实 Chrome 4 场景 E2E（含 `vite dev` 与 `vite preview`）。 |

### 1.3 明确非目标与红线

- **不安装** `react` / `react-dom` / `tailwindcss`，不新增 `src/react/**`。
- **不修改** `AppSessions_DomainReadModelRegistry` 注册清单（严格保持 **`84` 项**）。
- **不增删** 任何客户端 Push 监听器（严格保持 **`23` 文件 / `97` 条唯一 Push**）。
- **不修改** `CommonBlockPanel` AST 守护 8 文件白名单（`LegacyUiShell.ts` 仍在其中）。
- **不涉及** `src/egret/Web.ts`、`src/stages/StageManager.ts`、`src/visualAssets/SpriteManifest.ts`、`src/helpers/AssetLoader.ts` 等运行态/资源收口（归属 `0E-4b`）。
- **不修改** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、任何 `.exml`、`AllSkins.json`、`default.res.json`、`index.html`、`vite.config.ts`、`utils/publisher/index.js`、`AGENTS.md` 或根 `README.md`。
- **不手改** 任何生成产物；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件清单、既有守卫红线与目标架构图

### 2.1 受影响文件精确审计表

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 新建 Core | 1 | `src/uiBridges/LegacyRuntime.ts` | 纯 Core 过渡期门面：托管 `LegacyRuntimeHandle`、单飞 `ensureLegacyLoaded()`、只读状态快照与 `"legacyChunk"` 上报 |
| Barrel | 1 | [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L13-L15) | 在 L13 `UiBridges_BoardViewFactory` 后（L14）插入 `UiBridges_LegacyRuntime`，早于 `AuxiliaryTypes_ExternalStore`（原 L15） |
| 修改 Core | 2 | [src/uiBridges/BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts#L154-L235)<br>[src/stages/DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts#L264) | `BoardViewFactory` 增只读状态快照/订阅与 `"boardChunk"` 失败上报；`DomHost` 增 `isInstalled()` |
| 修改 Legacy | 2 | [src/gamePanels/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L214-L294)<br>[src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L1-L249) | `Manager` 增 pending + running 旧面板活跃计数订阅；`LegacyUiShell` 移除 `Stages_BoardRuntime`，增 `full`/`hybrid` 双模式、动态租约、`ensureLegacyEmbeddedReady`、`createLegacyRuntimeHandle` |
| 修改入口 | 1 | [src/Main.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/Main.ts#L1-L30) | 两段式 Core-First 动态入口、注册 `boardLoader` / `legacyLoader`、Stage 1 零依赖重试、Stage 2 `ClientErrorReporter` 去重上报与分段原地重试 |
| 新建测试 | 1 | `tests/legacy-runtime.test.mjs` | 覆盖 `UiBridges_LegacyRuntime`、`GamePanels_Manager` pending + running 计数、`LegacyUiShell` `full`/`hybrid` 动态租约及（可选独立脚本或内嵌）`dist/` 分包依赖图校验 |
| 扩展/适配测试 | 5 | [tests/board-view-factory.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-view-factory.test.mjs)<br>[tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs#L412-L435)<br>[tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs#L76-L148)<br>[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L1611-L2215)<br>[tests/dom-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs#L688-L850) | 详见 §6.1 测试矩阵 |

> [!NOTE]
> `src/internalBoard.ts` 与 `src/internalLegacy.ts` 导出清单与顺序零改动；`src/helpers/GameFlow.ts` 与 `src/uiBridges/MapPreviewBridge.ts` 已在 5 处 `goto*War` 与 `open()` 前接入 `await UiBridges_BoardViewFactory.ensureBoardLoaded()`，无需改动。

### 2.2 Tri-barrel 导出顺序与零 TDZ 核验

- **插入位置**：[src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L13-L15)：
  - L13：`UiBridges_BoardViewFactory`
  - **L14（新增）**：`export * as UiBridges_LegacyRuntime from "./uiBridges/LegacyRuntime.ts";`
  - 原 L14 → L15：`UiBridges_MapPreviewBridge`
  - 原 L15 → L16：`AuxiliaryTypes_ExternalStore`
  - 原 L374 → L375：`AppSessions_ClientErrorReporter`
- **零 TDZ 保证**：
  1. `BoardViewFactory.ts` 与 `LegacyRuntime.ts` 模块顶层均**不访问** `AuxiliaryTypes_ExternalStore` 或 `AppSessions_ClientErrorReporter`（前者改为 `import type` 或完全使用模块内轻量 `Set<Listener>` + `Object.freeze` 快照；后者仅在异步 `catch` 回调运行期内以 `AppSessions_ClientErrorReporter?.reportBootstrapError?.(...)` 安全惰性调用，兼容隔离 VM mock 环境与求值时序）。
  2. `LegacyRuntime.ts` 中使用 `import type { ... }` 仅引用类型或纯 TS 签名，不引入任何运行时值级前向依赖。
  3. 严禁在 `src/internalBoard.ts` 或 `src/internalLegacy.ts` 中重复声明 `UiBridges_LegacyRuntime`。

### 2.3 目标架构拓扑与双路径启动时序图

```mermaid
flowchart TD
    Main["src/Main.ts\n(Stage 1 零依赖入口)"]
    Core["Core: src/internal.ts\n(core-*.js)"]
    BVF["UiBridges_BoardViewFactory\n(status/subscribe + boardChunk 上报)"]
    LR["UiBridges_LegacyRuntime\n(过渡期门面 + legacyChunk 上报)"]
    DH["Stages_DomHost\n(isInstalled + waitForLoadingRetry)"]
    CER["AppSessions_ClientErrorReporter\n(reportBootstrapError)"]
    Board["Board: src/internalBoard.ts\n(board-*.js)"]
    BR["Stages_BoardRuntime\n(唯一安装源)"]
    Legacy["Legacy: src/internalLegacy.ts\n(legacy-*.js)"]
    LUS["UiBridges_LegacyUiShell\n(full / hybrid 双模式)"]
    GM["GamePanels_Manager\n(pending + running 旧面板计数)"]
    React["未来 React 壳\n(替换 Stage 2 启动分支)"]

    Main -->|"Stage 1: dynamic import"| Core
    Main -->|"Stage 2: registerBoardLoader"| BVF
    Main -->|"Stage 2: registerLegacyLoader"| LR
    Main -.->|"今日默认: ensureLegacyLoaded -> startLegacyApp"| LR
    React -.->|"未来: 直接挂载, 零预拉 legacy/board"| Core
    BVF -.->|"首次进战局/预览: dynamic import"| Board --> BR
    BVF -.->|"失败惰性上报"| CER
    LR -.->|"full 或命中旧面板: dynamic import"| Legacy --> LUS
    LR -.->|"失败惰性上报"| CER
    LUS -->|"订阅活跃数 (hybrid 动态租约)"| GM
    LUS -->|"未安装时安装 (full)"| DH
    Main -.->|"Stage 2 重试 UI"| DH
```

```mermaid
sequenceDiagram
    participant M as "Main.ts"
    participant C as "Core (internal.ts)"
    participant B as "Board (internalBoard.ts)"
    participant L as "Legacy (internalLegacy.ts)"
    participant G as "GamePanels_Manager"
    participant E as "EgretHost / DomHost"

    rect rgb(235, 245, 255)
        Note over M,E: 路径 A：今日默认全旧栈启动 + 首次进战局懒装 BoardRuntime
        M->>C: "Stage 1: import('./internal.ts')"
        M->>C: "Stage 2: registerBoardLoader + registerLegacyLoader"
        M->>L: "ensureLegacyLoaded() -> startLegacyApp() (full 模式)"
        L->>E: "acquireRenderLease('legacy-ui-shell') (常驻)"
        Note over L,B: "登录与大厅期间: Stages_BoardRuntime.isInstalled() === false, status === 'idle'"
        L->>C: "用户进战局/打开 MapPreview -> ensureBoardLoaded()"
        C->>B: "boardLoader -> import('./internalBoard.ts')"
        B->>B: "Stages_BoardRuntime.install() (status -> 'loaded')"
    end

    rect rgb(240, 253, 244)
        Note over M,E: 路径 B：未来 React-First 启动 + 按需 hybrid 旧面板动态租约
        M->>C: "Stage 1: import('./internal.ts')"
        M->>C: "Stage 2: registerBoardLoader + registerLegacyLoader + mount React"
        Note over C,E: "首屏零 legacy-*.js / 零 AllSkins.json / 零 board-*.js"
        C->>L: "命中未迁移旧面板 -> ensureLegacyLoaded() -> ensureLegacyEmbeddedReady()"
        L->>E: "install({ mode: 'hybrid' }) (不装 DomHost/SceneSync/Coordinator)"
        G->>L: "openPanel 开始 (_pendingLegacyOpenCount 0 -> 1)"
        L->>E: "acquireRenderLease('legacy-ui-hybrid') -> 画布可见"
        G->>L: "全部旧面板 close 结束 (count 1 -> 0)"
        L->>E: "释放 'legacy-ui-hybrid' 租约 -> 停帧并隐藏画布"
    end
```

---

## 3. 改造项 1：Core 侧 `BoardViewFactory` 状态化、`LegacyRuntime` 新建与 `DomHost.isInstalled()`

### 3.1 扩展 [src/uiBridges/BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts#L154-L235)

#### 3.1.1 新增导出类型与状态契约

```ts
export type BoardLoadStatus = "idle" | "loading" | "loaded" | "error";

export interface BoardLoadSnapshot {
    readonly status           : BoardLoadStatus;
    readonly hasFactory       : boolean;
    readonly lastErrorMessage : string | null;
    readonly revision         : number;
}

export type BoardLoadListener = (snapshot: BoardLoadSnapshot) => void;
```

#### 3.1.2 核心状态机与实现要点

1. **轻量订阅机制（零顶层依赖）**：模块内部维护 `const _listeners = new Set<BoardLoadListener>()`、`let _status: BoardLoadStatus = "idle"`、`let _lastErrorMessage: string | null = null`、`let _revision = 0` 与冻结缓存 `_snapshot: BoardLoadSnapshot`。提供 `getSnapshot()` 与幂等退订 `subscribe(listener)`，状态字段未变化时不递增 `revision`、不通知订阅方。
2. **状态跃迁与 `hasFactory` 同步**：
   - `registerFactory(factory)`：同步将 `_factory = factory`、`_status = "loaded"`、`_lastErrorMessage = null` 并发布快照；
   - token 匹配的 `unregister()`：将 `_factory = null`，若当前无在途 `_loadingPromise`，则将 `_status` 回退至 `"idle"`（若仍在加载中则保持 `"loading"`）；
   - `ensureBoardLoaded()`：
     - **快路径**：`hasFactory() === true` 时立即返回 `Promise.resolve()`（不调用 loader，确保状态为 `"loaded"`）；
     - **单飞复用**：`_loadingPromise != null` 时直接返回原 Promise；
     - **无 loader 安全兼容**：`_loader == null` 时保持既有契约，直接返回 `Promise.resolve()`（不置 `"error"`、不改 `"idle"`）；
     - **正常加载**：切至 `_status = "loading"`、`_lastErrorMessage = null`；
     - **同步抛错 / 异步 reject**：保留原始错误抛出语义；先按 `generation === _resetGeneration` 校验，仅当前代际下将 `_loadingPromise = null`、`_status = "error"`、`_lastErrorMessage = _extractErrorMessage(error)` 并通知订阅方；同时执行安全惰性上报：
       ```ts
       _reportBoardLoadError(error);
       // 内部: try { AppSessions_ClientErrorReporter?.reportBootstrapError?.("boardChunk", error); } catch {}
       ```
       确保上报本身异常或隔离 VM mock 缺省该方法时绝不覆盖原始错误；
     - **loader 正常 resolve**：仅在 `generation === _resetGeneration` 时清理 `_loadingPromise = null`；若 `hasFactory()` 为 `true` 则置 `"loaded"`，否则若无工厂（例如 loader 仅绑定 `MapPreviewBridge` adapter 的单测场景）将 `_status` 回退至 `"idle"`（不错误卡死在 `"loading"`，也不伪报 `"loaded"`）。
3. **代际复位 `resetForTest()`**：递增 `_resetGeneration` 与 `_factoryToken`，清空 `_factory` / `_loader` / `_loadingPromise` / `_listeners`，重置 `_status = "idle"`、`_lastErrorMessage = null`、`_revision = 0` 与初始冻结快照。

### 3.2 新建 Core 模块 `src/uiBridges/LegacyRuntime.ts`（`UiBridges_LegacyRuntime`）

#### 3.2.1 类型定义与完整对外 API

```ts
export type LegacyShellMode = "full" | "hybrid";

export interface LegacyShellInstallOptions {
    readonly mode?                          : LegacyShellMode;
    readonly installDomHost?                : boolean;
    readonly installSceneSync?              : boolean;
    readonly installUiBridgeAdapter?        : boolean;
    readonly installWarHudCoordinator?      : boolean;
    readonly installLegacyModalBackHandler? : boolean;
    readonly installStageScaleApplier?      : boolean;
}

export interface LegacyRuntimeHandle {
    readonly startLegacyApp           : () => Promise<void>;
    readonly install                  : (options?: LegacyShellInstallOptions) => void;
    readonly uninstallForTest         : () => void;
    readonly getInstalledMode         : () => LegacyShellMode | null;
    readonly ensureLegacyEmbeddedReady : (options?: Omit<LegacyShellInstallOptions, "mode">) => Promise<void>;
}

export type LegacyLoadStatus = "idle" | "loading" | "loaded" | "error";

export interface LegacyRuntimeSnapshot {
    readonly status           : LegacyLoadStatus;
    readonly hasHandle        : boolean;
    readonly lastErrorMessage : string | null;
    readonly revision         : number;
}

export type LegacyRuntimeListener = (snapshot: LegacyRuntimeSnapshot) => void;
export type LegacyLoader = () => Promise<LegacyRuntimeHandle>;
```

导出函数清单（与 `BoardViewFactory` 严格对称，并额外提供 `getHandle()` / `requireHandle()` 供按需调用方直接消费）：
- `registerHandle(handle: LegacyRuntimeHandle): () => void`（token 保护退订）
- `hasHandle(): boolean`
- `getHandle(): LegacyRuntimeHandle | null`
- `requireHandle(): LegacyRuntimeHandle`（未注册时抛 `[LegacyRuntime] Legacy runtime handle is not registered...`）
- `registerLegacyLoader(loader: LegacyLoader | null): void`
- `ensureLegacyLoaded(): Promise<LegacyRuntimeHandle>`
- `getSnapshot(): LegacyRuntimeSnapshot`
- `subscribe(listener: LegacyRuntimeListener): () => void`
- `resetForTest(): void`

#### 3.2.2 错误标记与防重复上报契约

- `ensureLegacyLoaded()` 在无 handle 且无 loader 时抛错（不同于 `BoardViewFactory` 的安全 no-op，因为调用方需要拿到 `LegacyRuntimeHandle`）；
- loader 同步抛错或异步 reject 时，先记录错误状态并惰性调用 `AppSessions_ClientErrorReporter?.reportBootstrapError?.("legacyChunk", error)`，再将该错误对象记录到模块私有 `WeakSet<object>`（或通过辅助查询函数 `isReportedLegacyChunkError(error: unknown): boolean` 暴露给 `Main.ts`）。`Main.ts` 捕获到 Stage 2 失败时，若 `isReportedLegacyChunkError(error)` 为 `true`，则跳过补报 `"legacyShellStart"`，根治同一 `legacyChunk` 失败的双重上报。
- loader 成功返回 `handle` 后，自动调用内部 `registerHandle(handle)` 并置 `_status = "loaded"`（即使外部已在 loader 内先调过 `registerHandle`，也以返回值幂等更新）。
- **红线提醒**：`UiBridges_LegacyRuntime` **不得**注册进 `AppSessions_DomainReadModelRegistry`（保持 **`84` 项**硬断言不变）。

### 3.3 扩展 [src/stages/DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts#L264)

新增最小只读查询方法：

```ts
export function isInstalled(): boolean {
    return _uninstall != null;
}
```

用途：`LegacyUiShell.install()` 在 `"full"` 模式下若发现外部（例如未来 React 根壳）已安装 `DomHost`，则不重复调用 `DomHost.install()`，也不在 `LegacyUiShell.uninstallForTest()` 中误卸载外部持有的 `DomHost`。

---

## 4. 改造项 2：`GamePanels_Manager` 活跃计数与 `LegacyUiShell` 剥离 `BoardRuntime` + 双模式/动态租约

### 4.1 扩展 [src/gamePanels/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L214-L294)

#### 4.1.1 为什么必须同时计入 `_pendingLegacyOpenCount`

`openViaCachedPanel`（L214）与 `openViaCreatePanel`（L235）都是先执行 `Stages_StageManager.getLayer(layerType).addUiChild(panel)` 与 `await Promise.all([panel.open(), panel.applyOpenData()])`，直到动画结束后才执行 `addRunningPanel(config, panel)`（L230 / L255）。如果仅统计 `_runningEntryDict` 中 `entry.kind === "legacy"` 的数量，**整个面板入场动画期间画布依然无渲染租约、`DomHost` 会把 `.egret-player` 保持在 `visibility: hidden` 且无 tick 驱动动画，导致严重黑屏/卡死**。

#### 4.1.2 精确实现设计

- 新增模块状态与监听器集合：
  ```ts
  type ActiveLegacyPanelCountListener = (count: number) => void;
  let _pendingLegacyOpenCount = 0;
  let _lastNotifiedActiveLegacyPanelCount = 0;
  const _activeLegacyPanelCountListeners = new Set<ActiveLegacyPanelCountListener>();
  ```
- 计算函数：
  ```ts
  export function getActiveLegacyPanelCount(): number {
      let runningLegacyCount = 0;
      for (const entry of _runningEntryDict.values()) {
          if (entry.kind === "legacy") {
              ++runningLegacyCount;
          }
      }
      return runningLegacyCount + _pendingLegacyOpenCount;
  }
  ```
- 通知函数 `_notifyActiveLegacyPanelCountIfChanged()`：仅当 `nextCount !== _lastNotifiedActiveLegacyPanelCount` 时更新并遍历 `Array.from(_activeLegacyPanelCountListeners)` 通知（支持订阅者在回调内重入退订）。
- 订阅接口：
  ```ts
  export function subscribeActiveLegacyPanelCount(
      listener: ActiveLegacyPanelCountListener,
  ): () => void
  ```
  退订幂等；订阅时不强制立即回调（由调用方自行读取 `getActiveLegacyPanelCount()` 完成初值同步，保持与 `ExternalStore` / `CanvasSurfaceBridge` 一致风格）。
- 关键接线点（零泄漏）：
  1. `openViaCachedPanel` 与 `openViaCreatePanel`：在 `addUiChild` **之前**执行 `++_pendingLegacyOpenCount; _notifyActiveLegacyPanelCountIfChanged();`；在 `try { ... addRunningPanel(...); } finally { --_pendingLegacyOpenCount; _notifyActiveLegacyPanelCountIfChanged(); }` 中配对递减（注意：`addRunningPanel` 应在 `finally` 递减**之前**完成，保证成功打开时计数平滑保持 `1 → 1` 而不会短暂跌落至 `0` 造成渲染租约抖动释放再重申请！）。
  2. `addRunningPanel`（L416）与 `doClose`（L282 `entry.kind === "legacy"` 分支 `removeUiChild` 并 `delete` 后）：调用 `_notifyActiveLegacyPanelCountIfChanged()`。
  3. 同步检查 `openViaCreatePanel` 中 `await createPanel(config)` 若抛错则尚未自增 `_pendingLegacyOpenCount`（或也可放在 `createPanel` 之后、`addUiChild` 之前，确保纯皮肤/构造异常不误触发画布闪烁；若希望 `createPanel` 期间无动画依赖，放在 `addUiChild` 前最精准）。

### 4.2 改造 [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L1-L249)

#### 4.2.1 彻底剥离 `Stages_BoardRuntime`

- 删除 L14 `Stages_BoardRuntime` 导入；
- 删除 L71 `Stages_BoardRuntime.install()`；
- 删除 L92 `Stages_BoardRuntime.uninstallForTest()`。
- **不变量**：此后 `LegacyUiShell.ts` 对 `Stages_BoardRuntime` 的 AST 引用数必须严格为 **`0`**（由 §6.2 零白名单 AST 守卫锁定）。

#### 4.2.2 双模式默认值对比表（`install(options?: LegacyShellInstallOptions)`）

| 选项 | `"full"`（默认，兼容现行 `startLegacyApp()`） | `"hybrid"`（未来 React-First 按需加载） |
| :--- | :-: | :-: |
| `installDomHost` | `true`（仅在 `!Stages_DomHost.isInstalled()` 时安装并记录所有权） | `false` |
| `installSceneSync` | `true` | `false` |
| `installUiBridgeAdapter` | `true` | `true` |
| `installWarHudCoordinator` | `true` | `false` |
| `installLegacyModalBackHandler` | `true` | `true` |
| `installStageScaleApplier` | `true` | `false` |
| 渲染租约策略 | **常驻** `Stages_EgretHost.acquireRenderLease("legacy-ui-shell")` | **动态**：订阅 `GamePanels_Manager.subscribeActiveLegacyPanelCount`，仅当 `count > 0` 时持有 `Stages_EgretHost.acquireRenderLease("legacy-ui-hybrid")`，`count === 0` 时立即释放 |

> [!TIP]
> 若 `install()` 已在某种模式下安装，再次调用时保持幂等早退；若调用方需要切换模式（例如测试中从 `"hybrid"` 切 `"full"`），必须先执行 `uninstallForTest()`。同时导出 `getInstalledMode(): LegacyShellMode | null` 供诊断与测试断言。

#### 4.2.3 新增导出函数

1. `ensureLegacyEmbeddedReady(options?: Omit<LegacyShellInstallOptions, "mode">): Promise<void>`：
   - 调用 `install({ ...options, mode : "hybrid" })`；
   - `await Stages_EgretHost.ensureLegacyUiReady()`（加载 `default.res.json` + `AllSkins.json` + `boot()` Egret，**不触发** `AppCore.bootstrap()`、**不下载** `bg_002` `main` 资源组）。
2. `createLegacyRuntimeHandle(): UiBridges_LegacyRuntime.LegacyRuntimeHandle`：
   - 返回包含 `startLegacyApp`、`install`、`uninstallForTest`、`getInstalledMode`、`ensureLegacyEmbeddedReady` 的冻结对象供 `Main.ts` 的 `legacyLoader` 返回。
3. **`startLegacyApp()`**：
   - 保持现行启动流程 100% 兼容，内部显式调用 `install({ mode : "full" })`（其余逻辑：并行 `ensureLegacyUiReady()`、`AppCore.bootstrap`、`onStorageReady`、`onBeforeFirstLoginScene`、`loadLegacyMainResourcesWithRetry()` 均原样保留）。
4. **`uninstallForTest()` 对称清理顺序**（仅释放本次 `install()` 实际安装的项）：
   1. 退订 `_unsubscribeActiveLegacyPanelCount` 并释放渲染租约（`_releaseRenderLease`：`legacy-ui-shell` 或 `legacy-ui-hybrid`）；
   2. 若本次安装了 `BwWarHudCoordinator` → `uninstallForTest()`；
   3. 若本次安装了 `stageScaleApplier` → `setStageScaleApplier(null)`；
   4. 若本次安装了 `legacyModalBackHandler` → 调用释放闭包；
   5. 若本次安装了 `LegacyScenePanelSync` → 调用退订闭包；
   6. 若本次安装了 `LegacyUiBridgeAdapter` → `uninstallForTest()`；
   7. 清空豁免列表与前台面板报告（`setModalExemptPanelIds([])`、`setYieldExemptPanelIds([])`、`clearLegacyForegroundPanelReport()`）；
   8. **仅当本次 `install()` 实际安装了 `DomHost`（`_ownsDomHost === true`）** → 调用 `_uninstallDomHost()`；
   9. 重置 `_installedMode = null`、`_isInstalled = false`。

---

## 5. 改造项 3：`Main.ts` 两段式 Core-First 入口、分段重试与错误上报去重

### 5.1 参考实现骨架（[src/Main.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/Main.ts)）

```ts
import loadingIcon from "./assets/resource/assets/texture/index/loadingIcon.png";

type CoreBarrel = typeof import("./internal.ts");

const logoCon = document.getElementById("logoCon");
if (logoCon) {
    logoCon.style.backgroundImage = "url(" + loadingIcon + ")";
}

let _corePromise: Promise<CoreBarrel> | null = null;
let _loadersRegistered = false;

function _renderFallbackRetry(message: string, onRetry: () => void): void {
    const loadingText = document.getElementById("loadingTxt");
    if (!loadingText) {
        return;
    }

    const retryButton = document.createElement("button");
    retryButton.textContent = "Retry";
    retryButton.onclick = () => {
        retryButton.disabled = true;
        loadingText.replaceChildren("Retrying...");
        onRetry();
    };
    loadingText.replaceChildren(message, " ", retryButton);
}

function _loadCore(): Promise<CoreBarrel> {
    if (_corePromise != null) {
        return _corePromise;
    }
    const promise = import("./internal.ts").catch(error => {
        _corePromise = null;
        throw error;
    });
    _corePromise = promise;
    return promise;
}

function _registerRuntimeLoaders(core: CoreBarrel): void {
    if (_loadersRegistered) {
        return;
    }
    _loadersRegistered = true;

    core.UiBridges_BoardViewFactory.registerBoardLoader(async () => {
        const { Stages_BoardRuntime } = await import("./internalBoard.ts");
        Stages_BoardRuntime.install();
    });
    core.UiBridges_LegacyRuntime.registerLegacyLoader(async () => {
        const { UiBridges_LegacyUiShell } = await import("./internalLegacy.ts");
        return UiBridges_LegacyUiShell.createLegacyRuntimeHandle();
    });
}

async function _waitForStage2Retry(core: CoreBarrel, message: string): Promise<boolean> {
    const didRender = await core.Stages_DomHost.waitForLoadingRetry(message);
    if (didRender) {
        return true;
    }
    return new Promise<boolean>(resolve => {
        if (!document.getElementById("loadingTxt")) {
            resolve(false);
            return;
        }
        _renderFallbackRetry(message, () => resolve(true));
    });
}

async function _startDefaultShell(core: CoreBarrel): Promise<void> {
    while (true) {
        try {
            const legacy = await core.UiBridges_LegacyRuntime.ensureLegacyLoaded();
            await legacy.startLegacyApp();
            return;
        } catch (error) {
            console.error("Failed to start legacy application.", error);
            if (!core.UiBridges_LegacyRuntime.isReportedLegacyChunkError(error)) {
                core.AppSessions_ClientErrorReporter.reportBootstrapError("legacyShellStart", error);
            }
            const shouldRetry = await _waitForStage2Retry(
                core,
                "Failed to load application. Please retry.",
            );
            if (!shouldRetry) {
                return;
            }
        }
    }
}

async function bootstrapApp(): Promise<void> {
    let core: CoreBarrel;
    try {
        core = await _loadCore();
    } catch (error) {
        console.error("Failed to load core application.", error);
        _renderFallbackRetry("Failed to load application. Please retry.", () => {
            void bootstrapApp();
        });
        return;
    }

    _registerRuntimeLoaders(core);
    await _startDefaultShell(core);
}

void bootstrapApp();
```

### 5.2 关键行为保障

1. **Stage 1 零依赖与边界洁净**：不访问任何 `window.*` 全局变量（如 `CLIENT_VERSION`、`GAME_VERSION`），不引入 `GameVersions_Constants` 副本，静态 import 仅保留 `loadingIcon.png` 与 `import type`（编译后完全擦除）。
2. **分段重试不重做已完成工作**：
   - `core-*.js` 加载失败时清除 `_corePromise` 并原地重试 `bootstrapApp()`；
   - `legacy-*.js` 或 `startLegacyApp()` 失败时**只原地循环重试 `_startDefaultShell(core)`**，不重新加载 Core、不重复注册 loader。
3. **无双重报错**：`legacyChunk` 失败由 `LegacyRuntime.ensureLegacyLoaded()` 统一上报；`Main.ts` 通过 `isReportedLegacyChunkError(error)` 判定，仅对 `startLegacyApp()` 等非 `legacyChunk` 异常补报 `"legacyShellStart"`。
4. **注意 `AppCore.bootstrap` 与 `ClientErrorReporter` 的配置时机**：若在 `AppCore.bootstrap()` 之前（即 `ensureLegacyLoaded()` 阶段）发生 `legacyChunk` 失败，`ClientErrorReporter` 的默认配置 `_enabled = true` 且 `_resolveServerUrl()` 会在函数体内惰性调用 `Networks_Manager.getServerUrl()`（已核实 `ClientErrorReporter.ts` 具备该兜底），因此无需等到 `AppCore.bootstrap()` 完成即可在开发态开关允许时正常推导 `/api/client-error` 端点并上报。
5. **未来切换 React-First 的最小 diff**：装完 React 后仅需把 `_startDefaultShell(core)` 替换为动态 `import("./react/mountApp.tsx")`（保留 `_loadCore()` 与 `_registerRuntimeLoaders(core)` 原样不变）。

---

## 6. 测试矩阵、AST 守卫、`dist/` 物理分包校验与常见踩坑

### 6.1 新建与受影响测试文件矩阵

| 测试文件 | 类型 | 具体覆盖 / 适配要点 |
| :--- | :-: | :--- |
| `tests/legacy-runtime.test.mjs` | **新建** | ① `UiBridges_LegacyRuntime`：未注册报错、token 保护退订、单飞去重、无 loader 抛错、同步/异步失败上报 `"legacyChunk"` 且记录 `isReportedLegacyChunkError`、失败清 in-flight 可重试、`resetForTest` 代际保护与不误污染；② `GamePanels_Manager`：`getActiveLegacyPanelCount` / `subscribeActiveLegacyPanelCount` 在 `openViaCachedPanel`/`openViaCreatePanel` **入场动画 pending 期即 `> 0`**、成功挂载 `1 -> 1` 零跌落、动画抛错 `finally` 归零不泄漏、`override` 面板不计入旧面板数、`close()` 结束并 `removeUiChild` 后才归零；③ `LegacyUiShell`：`"full"` 默认常驻 `"legacy-ui-shell"`、`"hybrid"` 默认跳过 DomHost/SceneSync/Coordinator/StageScaleApplier 且按活跃旧面板数动态持/放 `"legacy-ui-hybrid"`、`ensureLegacyEmbeddedReady` 不调 `AppCore.bootstrap` 与 `ensureLegacyMainResourcesReady`、外部已装 `DomHost` 时 `uninstallForTest` 不误拆 |
| [tests/board-view-factory.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-view-factory.test.mjs) | 扩展 | 断言 `getSnapshot()` 状态流转（`idle → loading → loaded`、`loading → error → loading → loaded`、无工厂仅绑定 adapter 的 loader resolve 后回退 `idle`）、`subscribe()` 去重与退订、`"boardChunk"` 上报（含上报自身抛错不掩盖原错误）、`resetForTest()` 清空监听与复位快照 |
| [tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs#L412-L435) | 扩展/适配 | ① 断言 `Main.ts` 零静态导入任何 Barrel 或业务模块；② 断言 `Main.ts` 必须同时包含 `./internal.ts`、`./internalBoard.ts` 与 `./internalLegacy.ts` 三个动态 `import(...)`，且禁止任何动态 `import()` 绕过三 Barrel；③ 断言 `"UiBridges_LegacyRuntime"` 存在于 `internal.ts`，且不在 `internalBoard.ts` / `internalLegacy.ts` 重复定义 |
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs#L76-L148) | **扩展 AST 守护** | ① `BOUNDARY_EXACT` 新增 `'src/uiBridges/LegacyRuntime.ts'`、`isForbiddenUiOrHostIdentifier` 允许名单新增 `'UiBridges_LegacyRuntime'`；② 新增**零白名单 AST 守卫**：禁止 `src/uiBridges/LegacyUiShell.ts` 出现 `Stages_BoardRuntime` 标识符引用（附正/负合成用例，确保注释/属性名不误报，导入/调用/别名均拦截） |
| [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L1611-L2215) | 适配 | ① `createLegacyShellHarness` 移除 `Stages_BoardRuntime` stub，补 `DomHost.isInstalled`、`GamePanels_Manager.getActiveLegacyPanelCount/subscribeActiveLegacyPanelCount`；② 断言 `LegacyUiShell.install()` 不调用 `Stages_BoardRuntime`；③ 重写 `Main.ts` 两阶段 VM 测试：验证 Stage 1 失败原地重试、Stage 1 成功仅注册 1 次 loader、Stage 2 `legacyChunk` 失败不重复补报 `"legacyShellStart"`、`startLegacyApp` 失败补报 `"legacyShellStart"` 且点 Retry 仅重跑 Stage 2 不重跑 Stage 1 |
| [tests/dom-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs#L688-L850) | 适配 | ① 增加 `Stages_DomHost.isInstalled()` 断言（安装前 `false`、安装后 `true`、卸载/复位后 `false`）；② 移除 `LegacyUiShell` 测试内多余的 `Stages_BoardRuntime` stub；③ 增加“外部已装 `DomHost` 时 `LegacyUiShell.install({ mode: 'full' })` + `uninstallForTest()` 不误拆外部 `DomHost`”用例 |

### 6.2 `dist/` 物理分包依赖图校验清单

在 `npm run build` 完成后，使用 Node 脚本（或在验证命令中一次性执行，不落盘仓库内临时文件）对 `dist/` 产物执行以下 5 项硬断言：

1. **`dist/index.html`**：零 `<link rel="modulepreload">` 或 `<script>` 静态指向 `board-*.js`、`legacy-*.js` 或 `AllSkins-*.json`。
2. **`dist/assets/index-*.js`**：解析 Vite 生成的 `__vite__mapDeps` 数组与每个 `import(...)` 的预载索引：
   - 加载 `internal.ts`（`core`）分支的预载依赖**仅允许**包含 `core-*.js` 与 `rolldown-runtime-*.js`，**严禁**包含 `board-*.js` 或 `legacy-*.js`；
   - 加载 `internalBoard.ts`（`board`）分支的预载依赖**严禁**包含 `legacy-*.js`。
3. **`dist/assets/core-*.js`**：零静态 `import` 指向 `board-*.js` 或 `legacy-*.js`，且不含 `Stages_BoardRuntime` / `UiBridges_LegacyUiShell` 标识符。
4. **`dist/assets/board-*.js`**：零静态 `import` 指向 `legacy-*.js`。
5. **`dist/assets/legacy-*.js`**：存在且体积正常，无重复打包 `core` 主体。

> [!IMPORTANT]
> 解析 `index-*.js` 的 `__vite__mapDeps` 时，需兼容 Vite 8 / Rolldown 压缩后的单引号/双引号/反引号字符串字面量（如 `` `assets/core-xxx.js` `` 或 `"assets/core-xxx.js"`），避免正则脆弱误报。

### 6.3 常见踩坑检查清单（8 条）

1. **Barrel TDZ 循环**：`UiBridges_BoardViewFactory`（L13）与 `UiBridges_LegacyRuntime`（L14）都早于 `AuxiliaryTypes_ExternalStore`（原 L15）与 `AppSessions_ClientErrorReporter`（原 L374），**严禁**在模块顶层读取它们；订阅采用轻量 `Set<Listener>`，错误上报仅在异步 `catch` 函数体内惰性调用并包裹 `try/catch`。
2. **`open()` 动画期黑屏陷阱**：`GamePanels_Manager` 的活跃旧面板计数若漏掉 `_pendingLegacyOpenCount`，在 `hybrid` 模式下首次打开旧面板的动画期间 Canvas 不会挂载渲染租约；且必须在 `addRunningPanel()` 执行**之后**的 `finally` 块里递减 `_pendingLegacyOpenCount`，避免 `1 → 0 → 1` 瞬态闪断。
3. **`DomHost` 所有权误卸载**：若未来 React 壳先调用了 `Stages_DomHost.install()`，之后按需进入 `LegacyUiShell.install()` 再执行 `uninstallForTest()` 时，若未通过 `DomHost.isInstalled()` 区分 `_ownsDomHost`，会误卸掉 React 依赖的 `CanvasSurfaceBridge` / `MapPreviewBridge` DOM 同步。
4. **`legacyChunk` 双重报错**：`LegacyRuntime.ensureLegacyLoaded()` 与 `Main.ts` 都会接触到同一次 chunk 加载失败异常；必须通过 `isReportedLegacyChunkError(error)` 判定避免对同一异常同时发送 `legacyChunk` 与 `legacyShellStart` 两条上报。
5. **`BoardViewFactory` 无工厂 resolver 兼容**：现有 [board-view-factory.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-view-factory.test.mjs#L421-L445) 中有“loader 仅绑定 `MapPreviewBridge` adapter 而不注册 factory”的用例，resolve 时若 `!hasFactory()` 应回退 `"idle"` 而非强置 `"loaded"` 或卡在 `"loading"`。
6. **隔离 VM 测试缺少新 mock 字段**：`app-core-bootstrap.test.mjs` 与 `dom-host.test.mjs` 的手写 `internal` stub 需补齐 `DomHost.isInstalled`、`GamePanels_Manager.getActiveLegacyPanelCount` / `subscribeActiveLegacyPanelCount`（以及 `ClientErrorReporter` 惰性访问安全）。
7. **不可触碰的既有全局守卫**：`DomainReadModelRegistry` 必须保持 **`84` 项**；客户端 Push 监听必须保持 **`23` 文件 / `97` 条唯一 Push**；`CommonBlockPanel` 必须严格局限在 **8 个白名单文件**内；`Main.ts` 严禁读取 `window.CLIENT_VERSION` / `window.GAME_VERSION`。
8. **`vite.config.ts` 手动分包与 `Main.ts` 类型导入**：`Main.ts` 里 `type CoreBarrel = typeof import("./internal.ts")` 仅为 TypeScript 类型，必须确保编译期完全擦除，不产生静态运行时依赖。

---

## 7. 分阶段实施与验收计划

### Phase 1：Core 基础设施（零 Legacy 耦合）

- 新建 `src/uiBridges/LegacyRuntime.ts`，在 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L13-L14) 紧随 `UiBridges_BoardViewFactory` 后导出。
- 扩展 [src/uiBridges/BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts#L154-L235)（状态快照、订阅、`"boardChunk"` 上报与 `resetForTest`）。
- 扩展 [src/stages/DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts#L264)（新增 `isInstalled()`）。
- 检查：执行 `npm run check` 验证 Core 类型闭环。

### Phase 2：Legacy 解耦与 `Main.ts` 两段式 Core-First 入口

- 扩展 [src/gamePanels/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L214-L294)（`_pendingLegacyOpenCount` + `getActiveLegacyPanelCount` + `subscribeActiveLegacyPanelCount`）。
- 改造 [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L1-L249)（移除 `Stages_BoardRuntime`、实现 `full`/`hybrid` 双模式、动态 `"legacy-ui-hybrid"` 租约、`getInstalledMode`、`ensureLegacyEmbeddedReady`、`createLegacyRuntimeHandle`、对称 `uninstallForTest`）。
- 改造 [src/Main.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/Main.ts#L1-L30)（两段式 Core-First 入口、注册两大 loader、Stage 1 零依赖重试、Stage 2 去重上报与分段重试）。

### Phase 3：单测、AST 守卫、环引用、Lint、构建与 `dist/` 物理分包图校验

依次运行（Windows PowerShell，独立步骤以 `;` 分隔并检查 `$LASTEXITCODE`）：

1. `npm run check`（`tsc --noEmit`）
2. `node --experimental-vm-modules --test tests/legacy-runtime.test.mjs tests/board-view-factory.test.mjs tests/internal-modules.test.mjs tests/infra-egret-boundary.test.mjs tests/app-core-bootstrap.test.mjs tests/dom-host.test.mjs`
3. `npm test`（含 `domain-read-models-lifecycle.test.mjs` 84 项、`ws-rpc-manager.test.mjs` 23/97 项、`constant-map-inlining.test.mjs` 等全量回归）
4. `npm run testEgretCircleRef`
5. 针对本次改动文件的 `npx eslint <modified-files>`
6. `npm run build`（验证 `tsc` + `vite build` + `inlineConstantMaps`）
7. 在内存中执行一次性 Node 脚本校验 §6.2 全部 5 项 `dist/` 物理分包依赖图断言（不向仓库写入临时文件）

### Phase 4：真实 Chrome 4 场景 E2E 验收

> [!IMPORTANT]
> 按本机调试规则，执行 E2E 时优先使用 **`chrome-devtools-local` MCP**（连接 `http://127.0.0.1:9222`），不静默回退至内置 `browser` subagent。验收结束关闭临时标签页并停止临时后台服务。

| 场景 | 验证步骤 | 预期结果 |
| :-: | :--- | :--- |
| 1 | `vite dev` 启动后打开登录页并登录进入大厅（不进战局、不开地图预览），通过 DevTools 检查 `Stages_BoardRuntime.isInstalled()`、`UiBridges_BoardViewFactory.getSnapshot()` 与 `UiBridges_LegacyRuntime.getSnapshot()` | 登录/大厅页渲染正常、0 JS 报错；进入战局前 `Stages_BoardRuntime.isInstalled() === false`、`BoardViewFactory` 为 `{ status: "idle", hasFactory: false }`、`LegacyRuntime` 为 `{ status: "loaded", hasHandle: true }` |
| 2 | 首次进入真实战局（如本地回放/单人/编辑器）或打开全屏 `MapPreview`，观察状态跃迁与棋盘渲染 | 真实触发 `ensureBoardLoaded() → boardLoader → Stages_BoardRuntime.install()`；状态变为 `{ status: "loaded", hasFactory: true }`，棋盘/预览正常渲染且可交互，0 JS 报错 |
| 3 | 在 `vite dev` 中通过测试/控制台调用验证 `hybrid` 动态按需渲染租约：先卸除默认 `full` 或在隔离测试页执行 `LegacyUiShell.install({ mode: "hybrid" })`，依次核查空闲态、打开旧面板（含动画期）、关闭全部旧面板后的 `EgretHost.getActiveRenderLeaseOwners()`、`CanvasSurfaceBridge.getSnapshot().isCanvasActive` 与 `.egret-player` 计算样式 | 空闲态无 `"legacy-ui-hybrid"` 租约且画布隐藏；打开旧面板（含 pending 期）自动持有 `"legacy-ui-hybrid"`、`isCanvasActive: true`、`.egret-player` 可见；全部关闭后租约自动释放、`isCanvasActive: false`、`.egret-player` 恢复 `visibility: hidden; pointer-events: none` |
| 4 | 启动临时 `vite preview`（`http://127.0.0.1:4173/`）进行生产包冒烟，配合 Chrome Network 面板核对实际加载顺序与 `dist/` 分包依赖图 | 登录页正常渲染、loading 遮罩消失、0 应用运行期错误；Network 中先加载 `index-*.js` → `core-*.js`，再按需拉取 `legacy-*.js` 与 `board-*.js`（无提前把 `board` 塞入 `core` 预载） |

### Phase 4 验收结果记录（2026-12-29）

- **关联提交与运行环境**：
  - 提交范围：`4092a856`（设计文档）、`544d9d13`（Phase 1：`UiBridges_LegacyRuntime`、`BoardViewFactory` 状态快照与 `"boardChunk"` 上报、`DomHost.isInstalled()`）、`7af82abe`（Phase 2：`LegacyUiShell` 剥离 `BoardRuntime`、`"full"` / `"hybrid"` 双模式与动态渲染租约、`Main.ts` 两段式 Core-First 入口）、`d728007a`（Phase 3：单测、三 Barrel 与 `LegacyUiShell` 零白名单 AST 守卫）。
  - 浏览器与工具：`chrome-devtools-local` MCP（`http://127.0.0.1:9222`），`Chrome/159.0.0.0`（Windows x64）；零仓库源码 / `appsettings*.json` / `README.md` / 外部仓改动。
  - 服务配置：复用预存 Vite dev `http://127.0.0.1:5173/`、MySQL `3306` 与调试 Chrome `9222`；场景 1/2 临时启动本地 `Twgs.MainServer`（`dotnet run --no-build`，`ws://127.0.0.1:4000`），场景 4 临时启动 `vite preview`（`http://127.0.0.1:4173/`）进行生产包与加载顺序核验。
- **自动化基线验证（全部退出码 `0`）**：
  - `npm run check`（`tsc --noEmit`）：通过（`0` 错误）。
  - `npm test`：**931 / 931** 通过，`0` 失败、`0` 跳过（`161.66s`），覆盖 `UiBridges_LegacyRuntime`、`LegacyUiShell` `full`/`hybrid` 动态租约、`BoardViewFactory` 状态快照与 `"boardChunk"` 上报、`Stages_DomHost.isInstalled()`、`Main.ts` 两段式 Core-First 入口与去重上报/分段重试、`LegacyUiShell.ts` 零 `Stages_BoardRuntime` AST 守卫（含正负合成用例）、`CommonBlockPanel` 8 文件白名单 AST 守卫、`DomainReadModelRegistry`（**84** 条目）与客户端 Push 监听（**97** 条唯一消息）。
  - `npm run testEgretCircleRef`：**7 / 7** 通过，`0` 失败（`31.23s`）。
  - `npm run build`（`tsc && vite build`）：成功（`8.51s`，`3239` modules transformed）；主要产物：`rolldown-runtime-XKyaHtl9.js` `0.72 kB`（gz `0.42 kB`）、`index-BWEbsE5n.js` `4.19 kB`（gz `1.86 kB`）、`board-C_Gz4Fqh.js` `506.88 kB`（gz `136.15 kB`）、`legacy-CyqAc4XP.js` `2,710.46 kB`（gz `408.17 kB`）、`core-B5W14ImB.js` `4,949.88 kB`（gz `730.21 kB`）、`AllSkins-BTNAzpvL.json` `1,777.54 kB`（gz `100.60 kB`）。
- **`dist/` 物理分包依赖图硬断言（§6.2 全部 5 / 5 通过）**：
  1. `dist/index.html`：共 4 个 `<link>` / `<script>` 标签，**0** 条引用 `board-*.js`、`legacy-*.js` 或 `AllSkins-*.json`。
  2. `dist/assets/index-BWEbsE5n.js`（`__vite__mapDeps`）：
     - `core-B5W14ImB.js` 仅预载 `['assets/core-B5W14ImB.js', 'assets/rolldown-runtime-XKyaHtl9.js']`（零 `board`、零 `legacy`）。
     - `board-C_Gz4Fqh.js` 仅预载 `['assets/board-C_Gz4Fqh.js', 'assets/rolldown-runtime-XKyaHtl9.js', 'assets/core-B5W14ImB.js']`（零 `legacy`）。
     - `legacy-CyqAc4XP.js` 预载 `['assets/legacy-CyqAc4XP.js', 'assets/rolldown-runtime-XKyaHtl9.js', 'assets/core-B5W14ImB.js', 'assets/board-C_Gz4Fqh.js']`。
  3. `dist/assets/core-B5W14ImB.js`：静态 `import` 仅 `['./rolldown-runtime-XKyaHtl9.js']`，零 `UiBridges_LegacyUiShell`；`Stages_BoardRuntime` 仅出现 1 次且位于 `BoardViewFactory.requireFactory` 的报错字符串字面量中。
  4. `dist/assets/board-C_Gz4Fqh.js`：静态 `import` 为 `['./rolldown-runtime-XKyaHtl9.js', './core-B5W14ImB.js']`（零 `legacy`）。
  5. `dist/assets/legacy-CyqAc4XP.js`：体积 `2,710,461` 字节，静态 `import` 为 `['./rolldown-runtime-XKyaHtl9.js', './core-B5W14ImB.js', './board-C_Gz4Fqh.js']`。
- **场景 1（`vite dev` 登录与大厅，`p0e4a2-dev`）**：
  - 登录页：`#outLoadingLayer` 已移除、`<canvas>` 为 `1280x720`，`Stages_BoardRuntime.isInstalled() === false`、`UiBridges_BoardViewFactory.getSnapshot()` 为 `{ status: "idle", hasFactory: false, lastErrorMessage: null, revision: 0 }`、`UiBridges_LegacyRuntime.getSnapshot()` 为 `{ status: "loaded", hasHandle: true, lastErrorMessage: null, revision: 2 }`、`UiBridges_LegacyUiShell.getInstalledMode() === "full"`、`Stages_DomHost.isInstalled() === true`、`activeRenderLeaseOwners: ["legacy-ui-shell"]`。
  - 大厅页：连接本地 `Twgs.MainServer` 并以游客身份登录进入 `Lobby`（`userId: 1000032`，未记录任何 Token 或密码；`activeLegacyPanelCount: 8`），`Stages_BoardRuntime.isInstalled()` 仍为 `false`、`BoardViewFactory` 快照保持 `{ status: "idle", hasFactory: false, lastErrorMessage: null, revision: 0 }`、`LegacyRuntime` 保持 `loaded`（内联截图已核实大厅渲染正常）。
  - Console 校验：**0** 条 JS / 应用运行期错误（仅存在切换本地服前默认远端 `wss://ws_legacy.tinywars.online/` 的 WebSocket 握手协议头错误记录 2 次）。
- **场景 2（首次真实战局与 `BoardRuntime` 按需懒加载 + `MapPreview`，`p0e4a2-dev`）**：
  - 在 `Stages_BoardRuntime.isInstalled() === false` 的大厅态拉取本地真实回放 `#1` 并执行 `await Helpers_GameFlow.gotoReplayWar(warData, 1)`，路由进入 `{ type: "ReplayWar", replayId: 1 }`：
    - `Stages_BoardRuntime.isInstalled()` 跃迁为 `true`，`UiBridges_BoardViewFactory.getSnapshot()` 跃迁至 `{ status: "loaded", hasFactory: true, lastErrorMessage: null, revision: 2 }`（由 `revision: 0` 经 `loading` → `loaded` 两次跃迁）。
    - `Stages_BoardHost.getMountedWar()` 与 `getMountedWarView()` 均非空，`isBoardActive: true`，`activeRenderLeaseOwners: ["legacy-ui-shell", "war-board"]`。
    - 交互验证：`cameraReady: true`，`rotateClockwise90()` 返回 `true`（`transformId: 0 → 1`），`resetBoardViewTransform()` 返回 `true`（`transformId: 1 → 0`）；内联截图已核实棋盘地形、单位、顶部/底部/右侧回放 HUD 渲染正常。
    - `MapPreview` 验证：`open()` 后 `{ isOpen: true, isReady: true }`、`isMapPreviewActive: true`、租约含 `["legacy-ui-shell", "war-board", "map-preview"]`；`close()` 后恢复 `{ isOpen: false, isReady: false }`、`isMapPreviewActive: false`、租约回落 `["legacy-ui-shell", "war-board"]`。
    - Console 校验：**0** 条新增 JS / 应用运行期错误。
- **场景 3（`hybrid` 模式动态渲染租约、pending 动画期与外部 `DomHost` 所有权保护，`p0e4a2-hybrid`）**：
  - 卸载默认 `full` 壳（确认 `installedMode: null`、`domHostInstalled: false`），先由模拟外部壳安装 `Stages_DomHost.install()`，再调用 `await UiBridges_LegacyUiShell.ensureLegacyEmbeddedReady()` 进入 `"hybrid"` 模式。
  - **空闲态**：`installedMode: "hybrid"`、`activeLegacyPanelCount: 0`、`leaseOwners: []`、`isRenderLoopAttached: false`、`isCanvasActive: false`、`.egret-player` 计算样式为 `visibility: hidden; pointer-events: none`。
  - **打开（pending 动画期）→ 运行态**：打开带动画的 `CommonHelpPanel`（标题 `"Hybrid Lease E2E"`），订阅回调**仅触发 1 次**且在 `checkIsPanelOpen === false`（pending 期）即切至 `count: 1`、`leaseOwners: ["legacy-ui-hybrid"]`、`isRenderLoopAttached: true`、`isCanvasActive: true`、`visibility: visible; pointer-events: auto`，成功挂载后无 `1 → 0 → 1` 抖动（内联截图已核实弹窗正常渲染）。
  - **关闭归零**：`closePanel` 后 `activeLegacyPanelCount: 0`、`leaseOwners: []`、`isRenderLoopAttached: false`、`isCanvasActive: false`、`.egret-player` 恢复 `visibility: hidden; pointer-events: none`。
  - **外部 `DomHost` 所有权保护**：`LegacyUiShell.uninstallForTest()` 后 `installedMode: null` 且 `Stages_DomHost.isInstalled()` 仍为 `true`；随后执行外部 `uninstallExternalDomHost()` 才恢复 `false`。
  - Console 校验：**0** 条 JS / 应用运行期错误（仅预期的默认远端 `wss://ws_legacy.tinywars.online/` 握手错误记录 4 次）。
- **场景 4（`vite preview` 生产包冒烟与两阶段加载顺序，`p0e4a2-prod`，`http://127.0.0.1:4173/`）**：
  - 登录页 `<canvas>`（`1280x720`）正常渲染、`#outLoadingLayer` 已移除（内联截图已核实），Console **0** 条 JS / 应用运行期错误（仅预期的默认远端 `wss://ws_legacy.tinywars.online/` 握手错误 1 次）。
  - `performance.getEntriesByType("resource")` 实际加载瀑布（证明 Stage 1 零预拉 `board` / `legacy`）：
    1. `index-BWEbsE5n.js`：`startTime 13.1ms` → `responseEnd 20.2ms`
    2. Stage 1：`core-B5W14ImB.js`（`26.5ms → 88.0ms`）、`rolldown-runtime-XKyaHtl9.js`（`26.6ms → 30.7ms`）
    3. Stage 2（`core` 完成 `74.7ms` 后发起）：`legacy-CyqAc4XP.js`（`162.7ms → 199.1ms`）、`board-C_Gz4Fqh.js`（`163.0ms → 174.9ms`）
    4. 资源清单：`CommonText.1-DFvE5CBc.json`（`252.8ms`）、`default.res-Bs0kwCB1.json`（`257.2ms`）、`AllSkins-BTNAzpvL.json`（`263.1ms`）、`CommonText.0-p6WwAco7.json`（`266.0ms`）、`uncompressed-B8Z6gChu.json`（`289.5ms`）、`common2-BK1ctcRL.json`（`304.0ms`）。
- **清理确认**：
  - 已关闭全部临时 Chrome 标签页（`34`/`35`/`36`），保留预存标签页 `4`。
  - 已停止全部临时后台服务（`Twgs.MainServer` `4000`/`11111`/`30001` 与 `vite preview` `4173`），确认端口已释放且保留预存 `3306`/`5173`/`9222`。
  - 三仓（`TinyWarsClientInVite`、`TinyWarsExternals`、`TinyWarsGameServerCs`）无临时脚本、截图或多余日志落盘；本次仅更新本文档并提交推送，未写任何密钥或 Token。
