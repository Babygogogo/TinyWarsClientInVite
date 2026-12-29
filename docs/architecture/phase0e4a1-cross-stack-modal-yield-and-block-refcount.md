# Phase 0E-4a1：跨栈模态叠放/让位协议与 Block 引用计数设计与实施文档

> **定位**：在 `npm install react` 前，打通 React overlay、`MapPreview`、Legacy `GamePanels_Manager`、`Block` 遮罩与 `CommonErrorPanel`（`Top` 层）之间的**跨栈模态叠放/让位/返回键统一仲裁协议**，并建立 Core 单例 `AppSessions_BlockStore` 以替代散落的双栈直调与非引用计数 `CommonBlockPanel`。
>
> **对齐状态**：2026-12-29 `/grill-me` 5 项核心决策已全部锁定（见 §1.2）；Phase 1～4 已全部实施、验证并记录验收结果（见 §7「Phase 4 验收结果记录」）。
>
> **前置阶段**：`0A`～`0E-3b`、`0D-1`～`0D-5c` 已完成（Client `8924661f` / Server `b4df44d3` / Externals `a62d5bd6e`）。
>
> **后续拆分文档**：`0E-4a2`（`Main.ts` / `BoardViewFactory.registerBoardLoader` / `LegacyUiShell` 懒加载解耦）、`0E-4b`（`Web.ts` / `SpriteManifest` 等运行态收口）、`0D-6a`/`0D-6b`（各自独立文档）。

---

## 1. 背景、缺口审计与锁定决策

### 1.1 已核实代码缺口（5 项）

基于 `src/` 与 `tests/` 当前源码核实，在双栈并存阶段（未来 React UI 逐步覆盖旧 Egret 面板）存在以下 5 个结构性缺口：

| # | 缺口 | 证据位置 | 后果 |
| :-: | :--- | :--- | :--- |
| 1 | **`CommonBlockPanel` 无引用计数，且 16 个业务文件双轨直调** | 5 个 Core 文件调 `UiBridges_AppUiBridge.openBlock/closeBlock`；11 个 Legacy 面板直调 `GamePanels_Manager.openPanel/closePanel(CommonBlockPanel)`（共 19 个流程） | 并发/嵌套阻塞互相覆盖或提前关闭；`AutoWarOpManager.ts:177` 与 `RogueLike/mains/Provider.ts:318` 对同一验证流程**双开单关**；5 处回放加载成功分支漏关，依赖切场景误清兜底。 |
| 2 | **跨栈模态无统一打开时序，无法支持 `React → Legacy → React` 嵌套** | [NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts#L59-L66) 见 `shouldYieldOverlayInput === true` 即盲目让位；[GamePanels/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L25) 使用独立 `_nextLegacyOpenSeq`，与 [NavigationStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationStore.ts#L39) 的 `_nextOverlaySeq` 互不可比 | 在 Legacy 模态之上新开的 React overlay 会被旧 Legacy 模态压住、被强制释放 `InputGate`，且 `Escape`/`Back` 错误先落给底层 Legacy 面板。 |
| 3 | **`LegacyScenePanelSync` 切路由会误关活跃 `CommonBlockPanel`** | [LegacyScenePanelSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyScenePanelSync.ts#L46)（及 L64/L107/L156/L175/L194/L212/L230）共 8 处 `closeAllPanelsExcept([...])` 均未豁免 `CommonBlockPanel` | 跨路由长流程（如 `gotoReplayWar`、`gotoSinglePlayerWar`、`gotoRlwCampPanel`）在目标场景同步瞬间清掉遮罩，提前暴露可交互 UI。 |
| 4 | **`DisplayLayerId.Top` 错误面板与 `Block` 优先级倒置且混入普通模态** | `Dict.ts` 中 `Top` 层（数值 `0`，视觉最高）仅有 **`CommonErrorPanel`**；`CommonBlockPanel` 位于 `Notify0` 层（数值 `3`）；[Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L72-L95) 与 [triggerTopLegacyModalBack](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L354-L382) 将 `CommonBlockPanel`、`CommonErrorPanel`、普通模态混为一谈 | 若将 `Block` 设为最高优先且未为 `Top` 层开豁免，发生未捕获错误弹出 `CommonErrorPanel` 时会被 `Block` 死锁；若 `CommonBlockPanel` 参与 `triggerTopLegacyModalBack()`，返回键行为将依赖面板自身偶然实现。 |
| 5 | **测试卸载与 `Block` 生命周期未闭环** | [LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts#L1-L79) 无 `uninstallForTest()`；[LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L74-L103) 未卸载桥接适配器；[NavigationStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationStore.ts#L533-L567) 登录重置未联动清理 `Block`；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L339-L413) 无 `BlockStore.resetForTest()` | 登出或测试切换时残留遮罩与 stale handler，且先 `openBlock` 后安装 `LegacyUiBridgeAdapter` 时无法补同步。 |

### 1.2 已锁定决策表（2026-12-29）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：`Block` 机制与迁移范围** | **方案 A** | 新建 Core [BlockStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/BlockStore.ts)（`src/internal.ts` L17），提供 token 引用计数栈、可选 `key` 去重（原地刷新并移至栈顶）、LIFO 栈顶显示、幂等 `release()`、`releaseBlockByKey(key)`、`withBlock(options, task)`。`AppUiBridge` 扩展 `acquireBlock` / `releaseBlockByKey` / `withBlock`，兼容 `openBlock` / `closeBlock` 映射到 `LEGACY_DEFAULT_BLOCK_KEY = "__legacy_default__"` 并惰性单订阅同步 `_handler`。**一次性迁移全部 16 个业务文件（5 Core + 11 Legacy，19 个流程）** 并加 AST 守护。 |
| **决策 2：跨栈模态叠放 / 让位 / 返回仲裁** | **方案 A（统一 `orderSeq`）** | 在 `UiBridges_CanvasSurfaceBridge` 上提供单一单调递增分配器 `allocateModalOrderSeq()`（`resetForTest()` 归零）。React `OverlayEntry`（`pushOverlay` 及 `updateOverlay(..., { bringToFront: true })`）、`MapPreview`（`setMapPreviewActive(true)`）、Legacy `GamePanels_Manager`（`addRunningPanel` 与 `openViaRunningPanel`）共用该序号。派生 `yieldReactOverlaysBelowSeq = Math.max(legacyTopErrorOrderSeq, legacyBlockOrderSeq, legacyModalMaxOrderSeq, mapPreviewOrderSeq)`。`orderSeq < yieldReactOverlaysBelowSeq` 的 React overlay 通过 CSS（`visibility: hidden; pointer-events: none`）保持挂载让位；`orderSeq > yieldReactOverlaysBelowSeq` 的新 React overlay 保持可见、持有 `InputGate` 并优先消费 `Escape`/`Back`，完整支持任意深度 **`React → Legacy → React`** 嵌套。 |
| **决策 3：`BlockStore` 生命周期与渲染同步** | **方案 A** | `Block` 在普通路由切换期间存活（覆盖 `gotoReplayWar`、`gotoSinglePlayerWar`、`gotoRlwCampPanel` 等跨路由流程）；`NavigationStore.resetStack(..., { isLoginReset: true })` 自动调用 `AppSessions_BlockStore.clearOnLoginReset()`，仅保留 `preserveOnLoginReset: true` 条目。`InputGate`（经 `NavigationOverlayCoordinator`）与 `NavigationBackController`（Priority `0b` 及 `_hasNonRootOrActiveFloatingUi()`）直接以 `BlockStore` 为唯一真相源。`LegacyUiBridgeAdapter.install()` 补同步已存在的活跃 `Block`，新增 `uninstallForTest()` 供 `LegacyUiShell.uninstallForTest()` 对称调用。`LegacyScenePanelSync` 全部 8 处 `closeAllPanelsExcept` 经 `_withActiveBlockException(...)` 豁免 `CommonBlockPanel`。`GamePanels_Manager._syncLegacyPanelReport()` 将 `CommonBlockPanel` 单独映射为 `legacyBlockOrderSeq`，排除出 `activeLegacyModalPanelIds` 与 `triggerTopLegacyModalBack()`。 |
| **决策 4：`Top` 错误层、`ToastStore` 与 `CanvasSurfaceBridge` 兼容** | **方案 A** | `DisplayLayerId.Top`（数值 `0`，当前仅 `CommonErrorPanel`）定义为 **Priority `0a > Block`（Priority `0b`）**，防止未捕获错误弹窗被 `Block` 死锁。Legacy `CommonErrorPanel` 释放 `InputGate`、`Escape` 让位给 Legacy、`popstate`/`apkBack`/`ui` 走 `triggerTopLegacyModalBack()` 关闭；React 覆写版 `Top` overlay 持有 `InputGate` 且 4 种返回源均直接关闭。**不新建 `ToastStore`**（留待 React 通过 `AppUiBridge.patchHandler` 接管）。`CanvasSurfaceBridge` 保留全部既有字段与旧 setter（`setActiveLegacyForegroundPanelIds`、`setActiveLegacyModalPanelIds`、`setActiveLegacyPanelIds`）100% 向后兼容，省略序号时自动分配/清零 `legacyModalMaxOrderSeq`。 |
| **决策 5：Barrel、守护、测试与真机 E2E** | **方案 A** | **不将 `AppSessions_BlockStore` 注册进 `DomainReadModelRegistry`**（保持 `tests/domain-read-models-lifecycle.test.mjs` 对 **`84`** 条目的严格断言）。在 `AppCore.resetForTest()` 中调用 `AppSessions_BlockStore.resetForTest()`。在 `tests/infra-egret-boundary.test.mjs` 增加禁止业务代码直接引用 `CommonBlockPanel` 的 AST 守护（仅允许 8 个基础设施文件白名单，并附正/负合成用例）。新建 `tests/block-store.test.mjs`，扩展/适配受影响测试文件，执行全套检查与 4 场景真实 Chrome `chrome-devtools-local` MCP E2E 验收。 |

### 1.3 明确非目标与红线

- **不安装** `react` / `react-dom` / `tailwindcss`，不新增 `src/react/**`。
- **不新建** `ToastStore`（浮动提示由未来 React 侧 `AppUiBridge.patchHandler` 直接承接）。
- **不涉及** `Main.ts`、`BoardViewFactory.registerBoardLoader`、`LegacyUiShell` 懒加载解耦（归属 `0E-4a2`）。
- **不涉及** `Web.ts`、`SpriteManifest`、`default.res.json` 等运行态收口（归属 `0E-4b`）。
- **不修改** `DomainReadModelRegistry`（保持 `84` 项）。
- **不修改** `CommonProto.proto`、`TinyWarsGameServerCs`、`TinyWarsExternals`、`.exml`、`AllSkins.json`、`index.html`、`README.md`。
- **不执行** `git stage` 或 `git commit`（除非用户另行明确指令）。
- **不手改** 任何生成产物（`src/proto/schema/`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json` 等）。

---

## 2. 影响范围审计与架构图

### 2.1 受影响文件清单总表

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 新建 Core | 1 | `src/appSessions/BlockStore.ts` | Token 引用计数 `Block` 栈、key 去重、LIFO 栈顶快照、`clearOnLoginReset`、`resetForTest` |
| Barrel | 1 | [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L15-L23) | 在 L16 `UiBridges_CanvasSurfaceBridge` 后插入 `AppSessions_BlockStore`（L17），早于 `NavigationStore`（原 L23） |
| 修改 Core | 12 | [src/uiBridges/CanvasSurfaceBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/CanvasSurfaceBridge.ts)<br>[src/uiBridges/AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts)<br>[src/appSessions/NavigationTypes.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationTypes.ts)<br>[src/appSessions/NavigationStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationStore.ts)<br>[src/appSessions/NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts)<br>[src/appSessions/NavigationBackController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationBackController.ts)<br>[src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)<br>[src/appSessions/WarSessionController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarSessionController.ts)<br>[src/multiPlayerWar/model/MpwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwModel.ts)<br>[src/warOperations/AutoWarOpManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/warOperations/AutoWarOpManager.ts)<br>[src/rogueLike/mains/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Provider.ts)<br>[src/rogueLike/mains/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts) | 7 个 Core 基础设施 + 5 个 Core `Block` 业务调用方（详见 §2.2） |
| Legacy 基础设施 | 4 | [src/gamePanels/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts)<br>[src/uiBridges/LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts)<br>[src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)<br>[src/uiBridges/LegacyScenePanelSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyScenePanelSync.ts) | `orderSeq` 上报与 `Top`/`Block`/模态分类、安装补同步与卸载、`closeAllPanelsExcept` 豁免 `CommonBlockPanel` |
| Legacy 业务面板 | 11 | 见 §2.2 完整迁移表（#6～#16） | 全部移除 `CommonBlockPanel` 直调，统一走 `UiBridges_AppUiBridge.withBlock(...)` |
| 新建测试 | 1 | `tests/block-store.test.mjs` | `BlockStore` 全量语义、并发/嵌套/去重/幂等/登录清理/`resetForTest` 单测 |
| 扩展/适配测试 | 12 | 见 §6.1 测试矩阵 | 跨栈仲裁、`orderSeq`、AST 守护、mock 适配与既有 `openBlock` 断言对齐 |

> [!NOTE]
> `src/gamePanels/Dict.ts`、`src/common/view/CommonBlockPanel.ts`、`src/uiBridges/PanelOpenDataMap.ts`、`src/internalLegacy.ts` 无需改动，但列入 `CommonBlockPanel` 基础设施白名单（见 §6.2）。

### 2.2 全部 16 个业务文件 `Block` 调用点迁移审计表（5 Core + 11 Legacy，19 个流程）

以下行号经全仓库扫描 `CommonBlockPanel` / `openBlock` / `closeBlock` 逐一核实：

| # | 归属 | 文件与当前行号 | 现状缺陷 | 目标写法 |
| :-: | :-: | :--- | :--- | :--- |
| 1 | Core | [WarSessionController.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/WarSessionController.ts#L380-L388) | 已有 `try/finally`，但直调 `openBlock`/`closeBlock`（无 token 隔离） | 改为 `await UiBridges_AppUiBridge.withBlock({ title, content }, () => war.loadCheckpoint(...))` |
| 2 | Core | [MpwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwModel.ts#L342-L354) | 无 `try/finally`；`Helpers_GameFlow.gotoMultiPlayerWar(warData)` 未 `await` | 用 `withBlock` 包裹 `getOngoingWarData` 与 `await Helpers_GameFlow.gotoMultiPlayerWar(warData)` |
| 3 | Core | [AutoWarOpManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/warOperations/AutoWarOpManager.ts#L141-L153)<br>[AutoWarOpManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/warOperations/AutoWarOpManager.ts#L174-L180) | L141 无 `try/finally` 且 `gotoMultiPlayerWar` 未 `await`；L177 在 `reqRlwSubmitLevelClear(war)` 后又开一次 `openBlock`，与 `Provider.ts:318` **双开单关** | L141 改 `withBlock` + `await gotoMultiPlayerWar`；L177 改调 `RogueLike_Mains_Provider.acquireValidationBlock()`（与 `Provider.ts` 共用 `key: "rlw-validation"`） |
| 4 | Core | [RogueLike/mains/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Provider.ts#L306-L344) | L318 开；L306/L325/L338/L344 关，散落 4 处且与 `AutoWarOpManager.ts:177` 抢占默认槽位 | 新增导出 `acquireValidationBlock()` 与 `releaseValidationBlock()`（固定 `key: "rlw-validation"`，使用 `acquireBlock` / `releaseBlockByKey`），统一替换 L306/L318/L325/L338/L344 |
| 5 | Core | [RogueLike/mains/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L229) | 非 `disconnected`/非 `serverError` 分支调 `closeBlock()` | 改调 `RogueLike_Mains_Provider.releaseValidationBlock()` |
| 6 | Legacy | `src/autoTourneys/mains/views/AtTourneyInfoPanel.ts:422,431` | 回放加载成功分支漏关 `CommonBlockPanel`（依赖切场景兜底） | 改 `UiBridges_AppUiBridge.withBlock` 包裹并 `await gotoReplayWar`（保留文件内其他面板引用） |
| 7 | Legacy | [CampaignCreateQuickSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/campaigns/views/CampaignCreateQuickSettingsPanel.ts#L95-L129) | 在通知回调 L95/L105 关闭、在 `_onTouchedBtnStart` L126 打开；依赖通知回调成对触发 | 核实 `reqCampaignCreateWar` 返回 `Promise` 且在 resolve 前同步派发通知；用 `withBlock` 包裹 `await Campaigns_Mains_Gateway.reqCampaignCreateWar(...)`，删除 L95/L105 关闭调用 |
| 8 | Legacy | `src/halfwayReplayWar/view/HrwWarMenuPanel.ts:170,182` | 无 `try/finally`；`gotoMultiPlayerWar` 未 `await` | 改 `withBlock` 包裹并 `await gotoMultiPlayerWar` |
| 9 | Legacy | `src/mail/view/MailPanel.ts:140,149`<br>`src/mail/view/MailPanel.ts:172,184` | L140 回放加载成功分支漏关；L172 无 `try/finally` | 两处均改 `withBlock` 包裹，回放分支补 `await gotoReplayWar` |
| 10 | Legacy | `src/multiPlayerWar/view/MpwMyWarListPanel.ts:165,177` | 无 `try/finally` | 改 `withBlock` 包裹并清理无用的 `Dict` 导入（若已无其他引用） |
| 11 | Legacy | `src/multiPlayerWar/view/MpwWarMenuPanel.ts:182,194` | 无 `try/finally`；`gotoHalfwayReplayWar` 未 `await` | 改 `withBlock` 包裹并 `await gotoHalfwayReplayWar` |
| 12 | Legacy | `src/replayWar/view/RwReplayListPanel.ts:143,152` | 回放加载成功分支漏关 | 改 `withBlock` 包裹并 `await gotoReplayWar` |
| 13 | Legacy | `src/replayWar/view/RwReplayProgressPanel.ts:124,129` | 无 `try/finally` | 改 `withBlock` 包裹（保留 `this.closePanel()`），清理无用 `Dict` 导入 |
| 14 | Legacy | `src/singlePlayerWar/view/SpwWarMenuPanel.ts:346,358` | 无 `try/finally`；`gotoMultiPlayerWar` 未 `await` | 改 `withBlock` 包裹并 `await gotoMultiPlayerWar` |
| 15 | Legacy | `src/users/views/UserWarHistoryPanel.ts:290,299`<br>`src/users/views/UserWarHistoryPanel.ts:353,362` | 两处回放加载成功分支均漏关 | 两处均改 `withBlock` 包裹并 `await gotoReplayWar`，清理无用 `Dict` 导入 |
| 16 | Legacy | `src/watchWar/view/WwOngoingWarsPanel.ts:125,137` | 无 `try/finally` | 改 `withBlock` 包裹，清理无用 `Dict` 导入 |

### 2.3 架构与守护约束提醒

1. **Tri-barrel 导出序（零 TDZ）**：[src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L1-L24) 中 `AppSessions_BlockStore` **必须**置于 `AuxiliaryTypes_ExternalStore`（L15）与 `UiBridges_CanvasSurfaceBridge`（L16）之后、`AppSessions_NavigationStore`（原 L23）之前；`resolveCrossStackModalState` 导出自 `NavigationOverlayCoordinator.ts`（L389），供 `NavigationBackController.ts`（L492）导入，**不新增**其他 barrel 条目。
2. **既有仓库刚性断言**：
   - `DomainReadModelRegistry` 严格断言 **`84`** 条目（`tests/domain-read-models-lifecycle.test.mjs`）——`BlockStore` 禁止注册进去。
   - 客户端 Push 监听器严格断言 **`23` 文件 / `97` 条唯一 Push 消息**（`tests/ws-rpc-manager.test.mjs`）——本阶段不得增删任何 Push 监听。
   - `src/appSessions/` 已位于 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_PREFIXES` 内，`BlockStore.ts` 自动受 Egret 边界守护。
3. **既有测试关键兼容点**：
   - [tests/navigation-overlay-coordinator.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/navigation-overlay-coordinator.test.mjs#L186-L189) 已有断言：`MapPreview` 激活且顶层存在 `blocking: true, dismissibleByEscape: false` 的 React overlay 时，按 `Escape` 应**吞掉且不关闭 `MapPreview`**（见 §5.2 仲裁表保留规则）。
   - `tests/ui-bridges.test.mjs`（L835–L920）在隔离 VM 中加载 `AppUiBridge`、`WarUiBridge`、`LegacyUiBridgeAdapter`，需配合 mock 或加载 `AppSessions_BlockStore`（且 `AppUiBridge` 采用惰性订阅避免模块求值期提前访问）。
   - `tests/app-core-bootstrap.test.mjs` 与 `tests/reconnect-sync.test.mjs` mock 了 `AppCore` 依赖，需补入 `AppSessions_BlockStore.resetForTest`。

### 2.4 跨栈分层与嵌套时序图

```mermaid
flowchart TD
    subgraph Core["Core 层 (src/internal.ts)"]
        CSB["CanvasSurfaceBridge\nallocateModalOrderSeq()\norderSeq 字段 & yieldReactOverlaysBelowSeq"]
        BS["AppSessions_BlockStore\ntoken 引用计数 / key 去重 / LIFO"]
        NS["AppSessions_NavigationStore\nOverlayEntry.orderSeq\nisLoginReset -> clearOnLoginReset()"]
        AUB["UiBridges_AppUiBridge\nacquireBlock / releaseBlockByKey / withBlock\n兼容 openBlock / closeBlock"]
        NOC["NavigationOverlayCoordinator\nresolveCrossStackModalState()\nInputGate 持有控制"]
        NBC["NavigationBackController\nrequestBack() Priority 0a->0b->1..3->4->5->6\n2s 哨兵重武装"]
    end

    subgraph Legacy["Legacy 层 (src/internalLegacy.ts)"]
        GM["GamePanels_Manager\nRunningPanelEntry.orderSeq\n分离 Top / Block / Modal"]
        LUA["LegacyUiBridgeAdapter\ninstall() 补同步 + uninstallForTest()"]
        LSP["LegacyScenePanelSync\n8 处 _withActiveBlockException()"]
        LUS["LegacyUiShell\nuninstallForTest() 对称清理"]
    end

    AUB -->|"惰性单订阅同步栈顶"| BS
    LUA -.->|"setHandler + 补同步活跃 Block"| AUB
    LUS -->|"uninstallForTest()"| LUA
    NS -->|"isLoginReset"| BS
    GM -->|"setActiveLegacyPanelState(...)"| CSB
    LSP -->|"保留 CommonBlockPanel"| GM
    BS --> NOC
    NS --> NOC
    CSB --> NOC
    NOC -->|"复用 resolveCrossStackModalState"| NBC
    BS --> NBC
    NS --> NBC
    CSB --> NBC
```

```mermaid
sequenceDiagram
    participant R1 as "React Overlay R1 (seq=1)"
    participant LM as "Legacy Modal (seq=2)"
    participant R2 as "React Overlay R2 (seq=3)"
    participant BS as "BlockStore (seq=4)"
    participant TE as "Legacy CommonErrorPanel (Top, seq=5)"
    participant CSB as "CanvasSurfaceBridge"
    participant NOC as "NavigationOverlayCoordinator"
    participant NBC as "NavigationBackController"

    R1->>CSB: "allocateModalOrderSeq() -> 1"
    Note over R1,NOC: "yieldReactOverlaysBelowSeq=0，R1 可见并持 InputGate"

    LM->>CSB: "allocateModalOrderSeq() -> 2 (legacyModalMaxOrderSeq=2)"
    CSB-->>NOC: "yieldReactOverlaysBelowSeq=2"
    Note over R1,NOC: "R1(1 < 2) CSS 隐藏让位，释放 InputGate"

    R2->>CSB: "allocateModalOrderSeq() -> 3"
    Note over R2,NOC: "R2(3 > 2) 可见并重新持 InputGate"
    NBC-->>R2: "Escape/Back 先关闭 R2 (seq=3)"
    Note over LM,NBC: "再次 Escape/Back 命中 LM (seq=2)"

    BS->>CSB: "acquireBlock() -> 活跃 (Priority 0b)"
    Note over BS,NOC: "Block 激活：释放 InputGate，拦截普通 Back"
    TE->>CSB: "打开 Top 层错误弹窗 (legacyTopErrorOrderSeq=5)"
    Note over TE,NBC: "Priority 0a(Top) > 0b(Block)：错误弹窗不被 Block 死锁"
    NBC-->>TE: "Escape 让位 Legacy / popstate&apkBack&ui 调 triggerTopLegacyModalBack()"
```

---

## 3. 事项一：`AppSessions_BlockStore` 与全量 `Block` 迁移

### 3.1 `src/appSessions/BlockStore.ts` 接口与不变量

挂在 `src/internal.ts` L17（紧随 `UiBridges_CanvasSurfaceBridge` L16），不依赖任何 `internalLegacy`、`DOM` 或 `Egret` 对象：

```ts
import {
    AuxiliaryTypes_ExternalStore,
    UiBridges_CanvasSurfaceBridge,
} from "../internal.ts";

export const LEGACY_DEFAULT_BLOCK_KEY = "__legacy_default__";

export interface BlockAcquireOptions {
    readonly title                 : string;
    readonly content               : string;
    readonly key?                  : string | null;
    readonly preserveOnLoginReset? : boolean;
}

export interface BlockEntry {
    readonly token                : number;
    readonly key                  : string | null;
    readonly title                : string;
    readonly content              : string;
    readonly preserveOnLoginReset : boolean;
    readonly orderSeq             : number; // 来自 UiBridges_CanvasSurfaceBridge.allocateModalOrderSeq() 或本地递增序号（见注）
}

export type BlockStoreSnapshot = Readonly<{
    entries     : readonly BlockEntry[];
    activeEntry : BlockEntry | null; // LIFO 栈顶：entries.length > 0 ? entries[entries.length - 1] : null
    isBlocked   : boolean;           // entries.length > 0
    revision    : number;
}>;
```

> [!IMPORTANT]
> `BlockEntry.orderSeq` 在 `acquireBlock` 时通过 `UiBridges_CanvasSurfaceBridge.allocateModalOrderSeq()` 分配，确保当 `Block` 存在时可与跨栈序号体系保持一致观测；同时仲裁层仍遵循决策 4：**活跃 `Block` 恒为 Priority `0b`**（仅次于 `DisplayLayerId.Top` 的 `0a`），不受低层模态序号影响。

**状态机不变量与 API 契约**：

1. **Snapshot 不可变与去重**：`entries` 与 `BlockStoreSnapshot` 均经 `Object.freeze(...)`；`release` 不存在 token、`releaseBlockByKey` 不存在 key、`clearOnLoginReset` 无可清除项时，返回原引用、**不递增 `revision`、不触发订阅者**。
2. **Token 语义（无 `key`）**：`acquireBlock(options)` 分配严格递增 `token` 并压入 `entries` 栈顶，返回**幂等** `() => void` 释放函数；多次调用同一 `release()` 仅首次生效。
3. **`key` 去重与移至栈顶**：若 `options.key` 为非空字符串且栈中已有相同 `key` 的条目，**原地更新** `title` / `content` / `preserveOnLoginReset` 并刷新 `orderSeq`（沿用原 `token` 或发新 `token`？**锁定：发新 `token`**，使旧 `release()` 闭包失效，避免旧请求延迟 resolve 时误关已被新请求续期的 keyed block），并将该条目**移至栈顶**（成为 `activeEntry`）。
4. **LIFO 栈顶展示**：`activeEntry` 始终为 `entries[entries.length - 1]`；栈顶释放后若仍有下层条目，`activeEntry` 自动回退到新的栈顶条目，桥接层立即以新栈顶的 `{ title, content }` 刷新展示（无需先关再开造成闪烁）。
5. **公开 API**：
   - `getSnapshot(): BlockStoreSnapshot`
   - `subscribe(listener: StoreListener<BlockStoreSnapshot>): () => void`
   - `hasActiveBlock(): boolean`
   - `getActiveEntry(): BlockEntry | null`
   - `acquireBlock(options: BlockAcquireOptions): () => void`
   - `releaseBlockByKey(key: string): boolean`
   - `withBlock<T>(options: BlockAcquireOptions, task: () => Promise<T> | T): Promise<T>`（`try { return await task(); } finally { release(); }`）
   - `clearOnLoginReset(): number`（仅保留 `preserveOnLoginReset === true` 的条目；若全部清除返回移除数）
   - `resetForTest(): void`（清空 `entries`、重置 `_nextToken = 0`、`_store.reset(true)`）

### 3.2 `src/internal.ts` 与 `AppCore.ts` 接线

- [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L15-L23)：在 L16 `export * as UiBridges_CanvasSurfaceBridge ...` 与 L17 `export * as Helpers_AssetLoader ...` 之间插入：
  ```ts
  export * as AppSessions_BlockStore from "./appSessions/BlockStore.ts";
  ```
- [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L339-L413)：在 `resetForTest()` 中调用 `AppSessions_BlockStore.resetForTest()`（位于 `AppSessions_NavigationStore.resetForTest()` 之前或紧随其后，保证测试结束态无残留）。
- `AppCore._resetToLogin()`（L570）经 `Helpers_GameFlow.gotoLogin()` 触发 `NavigationStore.resetStack(..., { isLoginReset: true })`，自动调用 `AppSessions_BlockStore.clearOnLoginReset()`，无需在 `AppCore._resetToLogin()` 中重复手动清理。

### 3.3 `UiBridges_AppUiBridge.ts` 扩展与惰性单订阅同步

在 [src/uiBridges/AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts#L262-L425) 中：

1. **新增导出**：
   - `acquireBlock(options: AppSessions_BlockStore.BlockAcquireOptions): () => void`
   - `releaseBlockByKey(key: string): boolean`
   - `withBlock<T>(options: AppSessions_BlockStore.BlockAcquireOptions, task: () => Promise<T> | T): Promise<T>`
2. **保留向后兼容**：
   - `openBlock(options: BlockOptions): void` → 转发至 `AppSessions_BlockStore.acquireBlock({ ...options, key: AppSessions_BlockStore.LEGACY_DEFAULT_BLOCK_KEY })`。
   - `closeBlock(): void` → 转发至 `AppSessions_BlockStore.releaseBlockByKey(AppSessions_BlockStore.LEGACY_DEFAULT_BLOCK_KEY)`。
3. **惰性单订阅同步 `_ensureBlockStoreSynced()`**：
   - **禁止**在 `AppUiBridge.ts` 模块顶层立即调用 `AppSessions_BlockStore.subscribe(...)`（避免 barrel 初始化顺序与隔离 VM 单测风险）。
   - 在 `setHandler(...)`、`patchHandler(...)`、`acquireBlock(...)`、`openBlock(...)` 首次触发时调用 `_ensureBlockStoreSynced()` 注册唯一监听器。
   - 同步规则（按 `_lastSyncedBlockSignature` 去重，避免无关 `revision` 变化引发重复 `openPanel`）：
     - 若 `activeEntry != null`：调用 `_handler.openBlock({ title: activeEntry.title, content: activeEntry.content })`。
     - 若 `activeEntry == null` 且此前已打开：调用 `_handler.closeBlock()`。
   - **在 `setHandler` / `patchHandler` 切换 `_handler` 后**：若当前 `AppSessions_BlockStore.getActiveEntry()` 非空且新 `_handler.openBlock !== _DEFAULT_HANDLER.openBlock`，立即向新 `_handler` 补发一次 `openBlock`，确保未来 React 挂载时或 `LegacyUiBridgeAdapter` 晚安装时不会漏掉已存在的活跃遮罩；当 `setHandler(null)` / `resetHandler()` 时重置 `_lastSyncedBlockSignature = null`，防止下一次安装误判为“已同步”。

> [!TIP]
> 未来 React 接入时，既可以通过 `AppUiBridge.patchHandler({ openBlock, closeBlock })` 接收同步，也可以直接 `useSyncExternalStore(AppSessions_BlockStore.subscribe, AppSessions_BlockStore.getSnapshot)` 订阅 `BlockStore`；二者均由同一真相源驱动。

### 3.4 Legacy 基础设施配合（3 个文件）

1. **[LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts#L1-L79)**：
   - 保留 `CommonBlockPanel` 在 `openBlock`/`closeBlock` 映射中的基础设施角色。
   - `install()`：调用 `UiBridges_AppUiBridge.setHandler(...)`（已由 `AppUiBridge` 补同步机制覆盖）并显式核对若 `AppSessions_BlockStore.getActiveEntry()` 非空则确保同步到位（幂等安全）。
   - 新增 `export function uninstallForTest(): void`：调用 `UiBridges_AppUiBridge.resetHandler()` 与 `UiBridges_WarUiBridge.resetHandler()`（先确认 `WarUiBridge` 是否有 `resetHandler`，若无则 `setHandler(null)`）。
2. **[LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L74-L103)**：
   - 在 `uninstallForTest()` 中对称调用 `UiBridges_LegacyUiBridgeAdapter.uninstallForTest()`（放在 `releaseLegacyModalBackHandler?.()` 与 `clearLegacyForegroundPanelReport()` 之间）。
3. **[LegacyScenePanelSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyScenePanelSync.ts#L44-L235)**：
   - 新增文件内私有辅助函数：
     ```ts
     function _withActiveBlockException(
         exceptions: GamePanels_Types.PanelConfig<unknown>[],
     ): GamePanels_Types.PanelConfig<unknown>[] {
         if (!AppSessions_BlockStore.hasActiveBlock()) {
             return exceptions;
         }
         const blockConfig = GamePanels_Dict.getDict().CommonBlockPanel;
         return exceptions.includes(blockConfig) ? exceptions : [...exceptions, blockConfig];
     }
     ```
   - 将全部 **8 处** `GamePanels_Manager.closeAllPanelsExcept([...])`（L46、L64、L107、L156、L175、L194、L212、L230）统一包裹为 `GamePanels_Manager.closeAllPanelsExcept(_withActiveBlockException([...]))`。
   - **关键时序**：登出时 `NavigationStore.resetStack([Login], { isLoginReset: true })` 会**先**调用 `AppSessions_BlockStore.clearOnLoginReset()`，**再**通知订阅者（含 `LegacyScenePanelSync`），因此 `Login` 场景同步时 `hasActiveBlock()` 已为 `false`（除非该条目显式声明 `preserveOnLoginReset: true`），普通 `Block` 会按预期随切回登录页一并关闭。

### 3.5 业务迁移细节与特殊场景

1. **`RogueLike_Mains_Provider` 验证遮罩收口**：
   ```ts
   const _RLW_VALIDATION_BLOCK_KEY = "rlw-validation";

   export function acquireValidationBlock(): void {
       UiBridges_AppUiBridge.acquireBlock({
           key     : _RLW_VALIDATION_BLOCK_KEY,
           title   : Lang_Utils.getText(Lang_TextType.TextType.RlwValidating),
           content : Lang_Utils.getText(Lang_TextType.TextType.A1032),
       });
   }

   export function releaseValidationBlock(): void {
       UiBridges_AppUiBridge.releaseBlockByKey(_RLW_VALIDATION_BLOCK_KEY);
   }
   ```
   - `AutoWarOpManager.ts:177` 与 `Provider.ts:318` 均调用 `acquireValidationBlock()`：因同一 `key: "rlw-validation"` 去重，彻底消除**双开单关**与默认槽位冲突。
   - `Provider.ts` L306/L325/L338/L344 与 `Gateway.ts` L229 均调用 `releaseValidationBlock()`：即使某路径提前释放，重复调用亦幂等返回 `false`，不误关其他业务并发持有的 `Block`。
2. **`CampaignCreateQuickSettingsPanel.ts`**：
   - 在 `_onTouchedBtnStart()` 回调中改为 `void UiBridges_AppUiBridge.withBlock({ title, content }, () => Campaigns_Mains_Gateway.reqCampaignCreateWar(...))`。
   - **实施前置核对**：Phase 2 改动前再次确认 `reqCampaignCreateWar` 的 `Promise` 必在 `MsgCampaignCreateWar` / `MsgCampaignCreateWarFailed` 派发完成后 settle（且网络超时/异常亦 reject 走 `finally` 释放），然后安全删除 L95/L105 的 `closePanel(CommonBlockPanel)`。
3. **5 处回放加载成功分支漏关修复**：
   - 涉及 `AtTourneyInfoPanel.ts:422`、`MailPanel.ts:140`、`RwReplayListPanel.ts:143`、`UserWarHistoryPanel.ts:290` & L353。
   - 全部改为 `withBlock` 包裹且在成功分支 `await Helpers_GameFlow.gotoReplayWar(...)`；依赖 `Block` 跨路由存活特性，遮罩会持续到目标回放场景就绪后再准确释放，不再依赖 `LegacyScenePanelSync` 误关兜底。

---

## 4. 事项二：统一 `orderSeq`、`CanvasSurfaceBridge` 与 `GamePanels_Manager` 改造

### 4.1 `UiBridges_CanvasSurfaceBridge.ts` 扩展

保留 [CanvasSurfaceBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/CanvasSurfaceBridge.ts#L7-L234) 全部既有字段与旧 setter（100% 向后兼容），新增统一单调分配器与跨栈时序字段：

```ts
export type CanvasSurfaceSnapshot = Readonly<{
    isCanvasActive                 : boolean;
    isBoardActive                  : boolean;
    isMapPreviewActive             : boolean;
    activeLegacyForegroundPanelIds : readonly string[];
    activeLegacyModalPanelIds      : readonly string[];
    shouldYieldOpaquePage          : boolean;
    shouldYieldOverlayInput        : boolean;
    // 新增：统一跨栈模态顺序号（0 表示当前无活跃对应项）
    legacyTopErrorOrderSeq         : number;
    legacyBlockOrderSeq            : number;
    legacyModalMaxOrderSeq         : number;
    mapPreviewOrderSeq             : number;
    yieldReactOverlaysBelowSeq     : number; // 派生：Math.max(legacyTopErrorOrderSeq, legacyBlockOrderSeq, legacyModalMaxOrderSeq, mapPreviewOrderSeq)
    webglContextState              : WebGlContextState;
    contextLostCount               : number;
    contextRestoredCount           : number;
    revision                       : number;
}>;
```

**新增导出**：

- `allocateModalOrderSeq(): number`：模块级 `let _nextModalOrderSeq = 0;`，每次返回 `++_nextModalOrderSeq`；`resetForTest()` 中将其归零。
- `setActiveLegacyPanelState(params: { readonly foregroundPanelIds: readonly string[]; readonly modalPanelIds: readonly string[]; readonly topErrorOrderSeq?: number; readonly blockOrderSeq?: number; readonly modalMaxOrderSeq?: number; }): CanvasSurfaceSnapshot`：
  - 将 `foregroundPanelIds`、`modalPanelIds` 规范化后，同时写入三个顺序号（缺省按 `0` 处理，且仅允许非负有限整数），统一重算 `shouldYieldOpaquePage`、`shouldYieldOverlayInput` 与 `yieldReactOverlaysBelowSeq`；全字段一致时返回 `prev`（不递增 `revision`）。

**旧 API 向后兼容语义**：

- `setMapPreviewActive(isActive)`：`false → true` 时 `mapPreviewOrderSeq = allocateModalOrderSeq()`；`true → false` 时清零为 `0`。
- `setActiveLegacyForegroundPanelIds(panelIds)`：保持既有行为，不改动任何模态 `orderSeq` 字段。
- `setActiveLegacyModalPanelIds(panelIds)` / `setActiveLegacyPanelIds({ foregroundPanelIds, modalPanelIds })`：
  - 若 `normalizedModal.length === 0`，自动将 `legacyModalMaxOrderSeq` 置为 `0`。
  - 若 `normalizedModal.length > 0` 且 `prev.legacyModalMaxOrderSeq === 0`（或面板集合发生**新增**），自动调用 `allocateModalOrderSeq()` 赋给 `legacyModalMaxOrderSeq`；若仅减少或集合不变则保留原 `legacyModalMaxOrderSeq`。
  - 保留 `shouldYieldOverlayInput = isMapPreviewActive || (activeLegacyModalPanelIds.length > 0)` 语义不变（旧消费者无需修改）。

> [!NOTE]
> `yieldReactOverlaysBelowSeq = Math.max(legacyTopErrorOrderSeq, legacyBlockOrderSeq, legacyModalMaxOrderSeq, mapPreviewOrderSeq)`。注意 `legacyBlockOrderSeq` 非零时即使某 React overlay 之前打开，`orderSeq < legacyBlockOrderSeq` 也会被让位；同时在仲裁层（§5.1）中，`Block` 本身恒处于 Priority `0b`，防止 `Block` 打开后又新开 React overlay 出现误放行。

### 4.2 `NavigationTypes.ts` 与 `NavigationStore.ts` 改造

1. **[NavigationTypes.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationTypes.ts#L76-L88)**：
   - 在 `OverlayEntry` 新增 `readonly orderSeq : number;`。
   - 在 `PushOverlayInput` 新增可选字段 `readonly orderSeq? : number;`（默认在 `NavigationStore.pushOverlay` 内调用 `UiBridges_CanvasSurfaceBridge.allocateModalOrderSeq()`）。
2. **[NavigationStore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationStore.ts#L16-L19)**：
   - `OverlayPatch` 扩展为支持 `readonly bringToFront? : boolean;`（**注意**：`bringToFront` 是动作标记，不写入 `OverlayEntry`）。
   - `pushOverlay(input)`：若替换现有同 `overlayId` 条目或新建条目，分配 `orderSeq = input.orderSeq ?? UiBridges_CanvasSurfaceBridge.allocateModalOrderSeq()`，并维持数组按推送顺序追加。
   - `updateOverlay(overlayId, patch)`：当 `patch.bringToFront === true` 时，分配新 `orderSeq = UiBridges_CanvasSurfaceBridge.allocateModalOrderSeq()`、将该条目移至 `overlayStack` 末尾、递增 `entry.revision` 与 `snapshot.revision`（即便其余字段无变化也不早退）。
   - `resetStack(routes, options)`（[L533-L567](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationStore.ts#L533-L567)）：
     - 当 `isLoginReset === true` 时，**先**调用 `const clearedBlocks = AppSessions_BlockStore.clearOnLoginReset();`（若 `!force && isStackSame && removed.length === 0 && clearedBlocks === 0` 才早退）；这样能确保即便当前已在 `Login` 路由且无 overlay，登出重置仍可正确清除残留 `Block`，且后续订阅者（含 `LegacyScenePanelSync`）观察到的 `BlockStore` 已是清理后状态。

### 4.3 `GamePanels_Manager.ts` 改造

在 [src/gamePanels/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L21-L389) 中：

1. **`RunningPanelEntry`（L21-L26）**：新增 `readonly orderSeq : number;`（保留 `openSeq` 供调试或日志兼容，亦可一并替换；建议保留 `openSeq` 并新增 `orderSeq` 以最小化日志/类型扰动）。
2. **`addRunningPanel`（L385）**：调用 `UiBridges_CanvasSurfaceBridge.allocateModalOrderSeq()` 写入 `entry.orderSeq`。
3. **`openViaRunningPanel`（L175）**：面板已打开时被再次 `openPanel` 复用，刷新 `entry.orderSeq = UiBridges_CanvasSurfaceBridge.allocateModalOrderSeq()`，并触发 `_syncLegacyPanelReport()`——使旧面板二次唤起能正确压到新近打开的 React overlay 之上。
4. **`_syncLegacyPanelReport()`（L72-L95）** 精确分类：
   - 跳过 `entry.kind !== "legacy"`、`config.layer === Bottom`、空 `panelId` 或在 `_yieldExemptPanelIdSet` 中的面板。
   - 所有其余面板加入 `foregroundPanelIds`。
   - 对非 `Scene` 且不在 `_modalExemptPanelIdSet` 中的面板：
     - **若 `config.layer === Graphics_Constants.DisplayLayerId.Top`**：更新 `topErrorOrderSeq = Math.max(topErrorOrderSeq, entry.orderSeq)`，同时**仍计入** `modalPanelIds`（保证旧消费者与既有 `activeLegacyModalPanelIds` 断言兼容）。
     - **若 `config === GamePanels_Dict.getDict().CommonBlockPanel`**：更新 `blockOrderSeq = Math.max(blockOrderSeq, entry.orderSeq)`，**不计入** `modalPanelIds`（`Block` 身份由 `BlockStore` 独占，不与普通 Legacy 模态混同，防止 `triggerTopLegacyModalBack()` 与 `activeLegacyModalPanelIds` 被 `CommonBlockPanel` 污染）。
     - **其余普通模态**：更新 `modalMaxOrderSeq = Math.max(modalMaxOrderSeq, entry.orderSeq)`，计入 `modalPanelIds`。
   - 统一调用 `UiBridges_CanvasSurfaceBridge.setActiveLegacyPanelState({ foregroundPanelIds, modalPanelIds, topErrorOrderSeq, blockOrderSeq, modalMaxOrderSeq })`。
   - 注意在 `clearLegacyForegroundPanelReport()`（L63）中改用 `setActiveLegacyPanelState({ foregroundPanelIds: [], modalPanelIds: [], topErrorOrderSeq: 0, blockOrderSeq: 0, modalMaxOrderSeq: 0 })`。
5. **`triggerTopLegacyModalBack()`（L354-L382）**：
   - 显式跳过 `config === GamePanels_Dict.getDict().CommonBlockPanel`（双保险）。
   - 比较规则维持 `DisplayLayerId` 数值反转（**`Top=0` 最小即最高**）：`(config.layer < topLayer) || ((config.layer === topLayer) && (entry.orderSeq > topOrderSeq))`。

> [!WARNING]
> **避免循环依赖检查**：`GamePanels_Manager` 位于 `internalLegacy.ts`，可直接引用 `GamePanels_Dict`（需确认 `GamePanels_Dict` 与 `GamePanels_Manager` 之间是否存在模块初始化顺序问题）。为避免顶层求值 TDZ，`_syncLegacyPanelReport()` 与 `triggerTopLegacyModalBack()` 内**只在函数执行期**访问 `GamePanels_Dict.getDict().CommonBlockPanel`（或者直接比对 `panelId === "CommonBlockPanel"`；优先使用函数内 `config.panelId === "CommonBlockPanel"` 或延迟读取 `GamePanels_Dict`，避免在 `Manager.ts` 引入新模块边）。 Phase 2 实施后必须跑 `npm run testEgretCircleRef` 与全量 `npm test` 验证零环引用。

---

## 5. 事项三：统一仲裁函数、Coordinator 与 BackController

### 5.1 单一真源仲裁函数 `resolveCrossStackModalState`

在 [src/appSessions/NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts)（`src/internal.ts` L389）定义并导出，`NavigationBackController.ts`（L492）直接导入复用，**零 TDZ、零重复逻辑**：

```ts
export type CrossStackBackTarget =
    | { readonly kind : "topErrorLegacy" }
    | { readonly kind : "topErrorReact"; readonly overlayId : string; readonly dismissibleByEscape : boolean }
    | { readonly kind : "block" }
    | { readonly kind : "legacyModal"; readonly orderSeq : number }
    | { readonly kind : "mapPreview"; readonly orderSeq : number }
    | { readonly kind : "reactOverlay"; readonly overlayId : string; readonly blocking : boolean; readonly dismissibleByEscape : boolean; readonly orderSeq : number }
    | { readonly kind : "none" };

export interface CrossStackModalResolution {
    readonly yieldReactOverlaysBelowSeq : number;
    readonly shouldHoldInputGate        : boolean;
    readonly hasActiveFloatingUi        : boolean; // 供 2s 退出哨兵重武装使用
    readonly activeTopTarget            : CrossStackBackTarget;
    readonly canDismissMapPreview       : boolean; // 兼容既有：MapPreview 上若压有 blocking & !dismissibleByEscape React overlay 则为 false
}

export function resolveCrossStackModalState(
    navSnapshot     : AppSessions_NavigationTypes.NavigationSnapshot,
    surfaceSnapshot : UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot,
    blockSnapshot   : AppSessions_BlockStore.BlockStoreSnapshot,
): CrossStackModalResolution;
```

### 5.2 完整跨栈优先级仲裁表（`0a → 0b → 1–3 → 4 → 5 → 6`）

| 优先级 | 命中条件 | 可见 / 让位规则 | `InputGate` | `Escape` | `browserPopState` / `apkBack` / `ui` |
| :-: | :--- | :--- | :-: | :--- | :--- |
| **0a** | `DisplayLayerId.Top`（`CommonErrorPanel`）：Legacy（`legacyTopErrorOrderSeq > 0`）或 React 覆写（`entry.layer === 0 && entry.panelId === "CommonErrorPanel"`，以 `orderSeq` 更高者胜） | `Top` 恒最高，压过 `Block` 与所有普通模态 | Legacy：释放<br>React：持有 | Legacy：`"yieldToLegacy"`<br>React：可关→`"consumed"`，否则 `"blocked"` | Legacy：调 `triggerTopLegacyModalBack()`<br>React：可关→关闭并 `"consumed"`，否则 `"blocked"` |
| **0b** | `blockSnapshot.isBlocked === true`（`AppSessions_BlockStore`） | `Block` 遮罩可见，压过全部普通模态与 `MapPreview` | **释放**（交由 `Block` 视图层拦截指针；避免阻塞后误死锁其它系统通道） | `"blocked"`（吞掉并 `preventDefault`） | `"blocked"`（不关闭底层路由或弹窗；但 `hasActiveFloatingUi = true` 维持退出哨兵） |
| **1–3** | 无 `0a`/`0b`，比较三者统一 `orderSeq`（`0` 视作不活跃）：<br>• Legacy 普通模态：`legacyModalMaxOrderSeq`<br>• 地图预览：`mapPreviewOrderSeq`<br>• React 栈顶有效 overlay：`topReactOverlay.orderSeq`（自栈顶向下取首个 `blocking` 或 `dismissibleByEscape` 项；同时计算 `topBlockingReactAboveCanvas`） | `entry.orderSeq < yieldReactOverlaysBelowSeq` 的 React overlay **CSS 隐藏让位**（`visibility: hidden; pointer-events: none`，保持挂载）；更高者可见 | 仅当胜出方为**持有 `blocking: true` 的 React overlay** 时持有；Legacy 模态或 `MapPreview` 胜出时释放 | • Legacy 胜：`"yieldToLegacy"`<br>• `MapPreview` 胜：若压有 `blocking && !dismissibleByEscape` React overlay → `"blocked"`（保留既有 `navigation-overlay-coordinator.test.mjs:186` 断言）；否则关 `MapPreview` → `"consumed"`<br>• React 胜：若 `dismissibleByEscape` → 关并 `"consumed"`；若 `blocking` → `"blocked"` | • Legacy 胜：调 `triggerTopLegacyModalBack()`<br>• `MapPreview` 胜：同 `Escape`（受 `canDismissMapPreview` 保护）<br>• React 胜：同 `Escape`（关闭原因 `"back"`） |
| **4** | `activeTopTarget.kind === "none"` 且 `isWarRoute(currentRoute)` | 战场主画面 | 释放 | 交 `_warBackHandler`，未处理返回 `"yieldToWar"` | 交 `_warBackHandler`；未处理时 `ui` → `"noop"`，其余落入 6 |
| **5** | 非战局、非根路由 | 页面主视图 | 释放 | `popOrFallback()` → `"consumed"` | `popOrFallback()`（非 `ui` 播放取消音效）→ `"consumed"` |
| **6** | 根路由（`Boot`/`Login`/`Lobby`/战局回退） | 根视图 | 释放 | `"noop"` | `ui` → `"noop"`；`apkBack` → `"exitAllowed"`；`browserPopState` → 首击 `"rootWarning"`（2s 窗口），双击 `"exitAllowed"` |

> [!CAUTION]
> **细节校验 — `MapPreview` 与不可关闭阻塞 React overlay 的历史测试兼容**：
> `tests/navigation-overlay-coordinator.test.mjs:186-189` 测试序列为：先 `pushOverlay('lower')`，再 `pushOverlay('block', { blocking: true, dismissibleByEscape: false })`，再 `setMapPreviewActive(true)`，最后按 `Escape` 断言 `prevented: true, stopped: true` 且 `mapPreviewCloseCount === 0`。
> 在统一 `orderSeq` 下，`setMapPreviewActive(true)` 的 `orderSeq` 会**高于**此前 `pushOverlay('block')` 的 `orderSeq`！
> 若不加兼容判断，`MapPreview` 会被 `Escape` 关掉并破坏既有断言。因此规定：`canDismissMapPreview` 在判断时扫描 `navSnapshot.overlayStack` 顶层（或任意未被更高 Legacy 覆盖的）`entry` —— 若栈顶 `topOverlay` 同时满足 `topOverlay.blocking && !topOverlay.dismissibleByEscape`，则 `canDismissMapPreview = false`，`requestBack` 返回 `"blocked"`。这同时符合“存在不可取消的模态阻塞时不允许误关底层地图预览”的产品语义。

> [!NOTE]
> **关于 `shouldHoldInputGate` 的 `Top` 层判定**：当 React 覆写 `CommonErrorPanel` 时（`entry.source === "override" && entry.panelId === "CommonErrorPanel" && entry.layer === Graphics_Constants.DisplayLayerId.Top`），`entry.layer === 0` 且应作为 Priority `0a` 胜出方持有 `InputGate`。同时注意：`OverlayEntry.layer` 的默认值当前在 `NavigationStore.ts:595` 也是 `0`！因此**严禁仅凭 `entry.layer === 0` 识别 `CommonErrorPanel`**，必须联合校验 `entry.panelId === "CommonErrorPanel"`（或未来在 `OverlayEntry` 增加显式 `isTopError?: boolean`，本阶段优先使用 `entry.panelId === "CommonErrorPanel"`，避免扩大 `NavigationTypes` 变更面）。

### 5.3 `NavigationOverlayCoordinator.ts` 改造

1. `NavigationOverlayCoordinatorRuntimeAdapter` 新增：
   - `getBlockSnapshot : () => AppSessions_BlockStore.BlockStoreSnapshot`
   - `subscribeBlock   : (listener: (snapshot: AppSessions_BlockStore.BlockStoreSnapshot) => void) => () => void`
   （`_defaultRuntimeAdapter` 绑定至 `AppSessions_BlockStore`）。
2. `install()` 同时订阅 `navigation`、`canvasSurface`、`block` 三源；卸载时逆序退订。
3. `_syncModalBlocker()` 改为直接计算 `const shouldHold = resolveCrossStackModalState(...).shouldHoldInputGate;`。
4. `createOverlayBackedOverride`（[L166-L176](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts#L166-L176)）：复用已存在的 `activeSession.overlayId` 执行 `updateOverlay` 时，补充 **`bringToFront: true`**，确保被覆写的 React 面板再次打开时刷新 `orderSeq` 并顶到最前。
5. `_onDomKeydown` 透传 `getBlockSnapshot: adapter.getBlockSnapshot` 给 `NavigationBackController.handleDomEscape`。
6. 新增导出辅助查询（供未来 React overlay 宿主消费）：
   - `getCrossStackModalState(): CrossStackModalResolution`
   - `isOverlayYielded(overlayId: string): boolean`（若为胜出的 `topErrorReact` 返回 `false`；若 `blockSnapshot.isBlocked` 返回 `false` 或由 React `Block` 组件自身盖在其上；否则返回 `entry.orderSeq < resolution.yieldReactOverlaysBelowSeq`）。

### 5.4 `NavigationBackController.ts` 改造

1. `BackRequestOverrides` 与 `NavigationBackControllerRuntimeAdapter` 新增：
   - `getBlockSnapshot? : () => AppSessions_BlockStore.BlockStoreSnapshot`
   - `subscribeBlock    : (listener: ...) => () => void`（仅 Adapter 必填，默认绑定 `AppSessions_BlockStore`）。
2. `installBrowserBackSentinel()` 同时订阅 `block` 变化以驱动 `_onStateChangedForSentinel()`。
3. `_hasNonRootOrActiveFloatingUi()` 改为直接复用 `resolveCrossStackModalState(...).hasActiveFloatingUi`（含 `blockSnapshot.isBlocked` 与 `legacyTopErrorOrderSeq > 0`），保证 `Block` 或 `Top` 错误弹窗出现时能立即将 2s 退出窗口重新武装回 `"armed"`。
4. `requestBack(source, overrides)` 改为调用 `AppSessions_NavigationOverlayCoordinator.resolveCrossStackModalState(navSnapshot, surfaceSnapshot, blockSnapshot)`，严格按 §5.2 表派发 `0a → 0b → 1–3 → 4 → 5 → 6`。

---

## 6. 测试矩阵、AST 守护与常见踩坑

### 6.1 新建与受影响测试文件矩阵

| 测试文件 | 类型 | 具体覆盖 / 适配要点 |
| :--- | :-: | :--- |
| `tests/block-store.test.mjs` | **新建** | Token 引用计数叠加与乱序释放、同一 `release()` 幂等、`key` 去重原地刷新并移至栈顶且旧 token 失效、LIFO 回退、noop 不递增 `revision`、快照冻结、`withBlock` 同步/异步抛错必释放、`clearOnLoginReset` 仅保留 `preserveOnLoginReset: true`、`resetForTest` 归零 |
| `tests/canvas-surface-bridge.test.mjs` | 扩展 | `allocateModalOrderSeq()` 单调性及 `resetForTest()` 归零；`setActiveLegacyPanelState` 全字段与 `yieldReactOverlaysBelowSeq`；`setMapPreviewActive(true/false)` 分配与清零；旧 setter（`setActiveLegacyModalPanelIds`、`setActiveLegacyPanelIds`）100% 向后兼容 |
| `tests/navigation-overlay-coordinator.test.mjs` | 扩展 | 保留 L186 `MapPreview` + 不可关闭阻塞 overlay 断言；新增 `React(1) → Legacy(2) → React(3)` `InputGate` 切换与 `isOverlayYielded`；`Block` 释放 `InputGate`；Legacy/React `CommonErrorPanel(Top)` Priority `0a > 0b`；`createOverlayBackedOverride` 二次打开 `bringToFront: true` |
| `tests/navigation-back-controller.test.mjs` | 扩展 | `0a`（Legacy & React `Top` 错误）穿透 `0b`（`Block`）；`Block` 拦截 4 类返回源并重武装 2s 退出哨兵；`React(1) → Legacy(2) → React(3)` 逐层退栈；`MapPreview` 与普通模态 `orderSeq` 交错 |
| `tests/panel-override-registry.test.mjs` | 适配 | 确认 `updateOverlay(..., { bringToFront: true })` 及 `orderSeq` 对现有覆写注册表测试无回归；若断言完整 `OverlayEntry` 深相等需补 `orderSeq` |
| `tests/ui-bridges.test.mjs` | 扩展/适配 | 隔离 VM 中补 mock 或加载 `AppSessions_BlockStore`；验证 `openBlock`/`closeBlock` 映射 `LEGACY_DEFAULT_BLOCK_KEY`、惰性单订阅同步、晚安装 `setHandler` 补同步、`acquireBlock`/`releaseBlockByKey`/`withBlock` |
| `tests/infra-egret-boundary.test.mjs` | **扩展 AST 守护** | 新增守护：扫描 `src/**/*.{ts,tsx}`，禁止在 **8 个基础设施白名单文件**之外出现 `CommonBlockPanel` 标识符（AST 或精确词法检查）；并附正/负合成测试用例验证守护有效；同时确认 `src/appSessions/BlockStore.ts` 自动受 `BOUNDARY_PREFIXES` 保护 |
| `tests/app-core-bootstrap.test.mjs` | 适配 | Mock 中补齐 `AppSessions_BlockStore.resetForTest`（及登录重置联动断言） |
| `tests/reconnect-sync.test.mjs` | 适配 | Mock 中补齐 `AppSessions_BlockStore.resetForTest` |
| `tests/war-session-controller.test.mjs` | 适配/扩展 | 确认 L241-242 / L598 经 `AppUiBridge` `openBlock`/`closeBlock` 或 `withBlock` mock 仍按预期成对触发且抛错释放 |
| `tests/bw-war-hud-coordinator.test.mjs` | 适配 | 核对 L443-470 `openBlock`/`closeBlock` 断言与新 API 兼容 |
| `tests/domain-read-models-m5.test.mjs` | 适配 | 核对 L325-326 `openBlock`/`closeBlock` mock 对齐 |
| `tests/single-player-dual-wars.test.mjs` | 适配 | 核对 L528-531 `openBlock`/`closeBlock` mock 对齐 |

### 6.2 `CommonBlockPanel` AST 守护白名单（严格 8 文件）

1. `src/gamePanels/Dict.ts`
2. `src/gamePanels/Manager.ts`
3. `src/common/view/CommonBlockPanel.ts`
4. `src/uiBridges/LegacyUiBridgeAdapter.ts`
5. `src/uiBridges/LegacyScenePanelSync.ts`
6. `src/uiBridges/LegacyUiShell.ts`
7. `src/uiBridges/PanelOpenDataMap.ts`
8. `src/internalLegacy.ts`

### 6.3 常见踩坑检查清单（8 条）

1. **误把 `OverlayEntry.layer === 0` 当成 `Top` 错误层**：`NavigationStore.pushOverlay` 默认 `layer` 就是 `0`，识别 React 覆写 `CommonErrorPanel` **必须**同时校验 `entry.panelId === "CommonErrorPanel"`。
2. **`key` 去重后旧 `release()` 误关新请求**：同 `key` 再次 `acquireBlock` 必须生成新 `token`，旧闭包释放时因匹配不到旧 `token` 而成为 noop。
3. **`AppUiBridge` 顶层急切订阅导致 TDZ / VM 失败**：`AppSessions_BlockStore.subscribe` 必须惰性绑定，在 `resetHandler()` 时清零 `_lastSyncedBlockSignature`。
4. **忘记在 `NavigationStore.resetStack` 的早退条件中纳入 `clearedBlocks`**：若当前已在 `Login` 路由且无 overlay，仅靠 `removed.length === 0` 早退会漏清残留 `Block`。
5. **`GamePanels_Manager` 与 `GamePanels_Dict` 循环依赖**：在 `Manager.ts` 函数内按 `config.panelId === "CommonBlockPanel"`（或延迟调用）判断，避免新增静态环引用。
6. **`CampaignCreateQuickSettingsPanel` 通知时序假设**：删除 L95/L105 前务必核实 `reqCampaignCreateWar` 的 `Promise` 覆盖全部失败/超时/成功分支后再 settle。
7. **`MapPreview` + 不可关闭阻塞 overlay 回归**：不要破坏 `tests/navigation-overlay-coordinator.test.mjs:186` 断言（§5.2 `canDismissMapPreview`）。
8. **严禁改动 `DomainReadModelRegistry` 或 Push 监听**：实施后跑全量 `npm test` 确保 `84` 条目与 `23` 文件 / `97` Push 断言全部通过。

---

## 7. 分阶段实施与验证计划

### Phase 1：Core 基础设施（零 Legacy 耦合）

- 新建 `src/appSessions/BlockStore.ts`，在 `src/internal.ts` L17 导出。
- 扩展 `CanvasSurfaceBridge.ts`、`NavigationTypes.ts`、`NavigationStore.ts`、`AppUiBridge.ts`、`AppCore.ts`。
- 改造 `NavigationOverlayCoordinator.ts`（含导出 `resolveCrossStackModalState`）与 `NavigationBackController.ts`。
- 检查：运行 `npm run check` 确保 Core 类型闭环。

### Phase 2：Legacy 基础设施与 16 个业务文件迁移

- 改造 `GamePanels/Manager.ts`、`LegacyUiBridgeAdapter.ts`、`LegacyUiShell.ts`、`LegacyScenePanelSync.ts`。
- 迁移全部 5 个 Core 文件（含 `RogueLike_Mains_Provider.acquireValidationBlock/releaseValidationBlock`）与 11 个 Legacy 面板（含 5 处回放漏关修复与 `CampaignCreateQuickSettingsPanel` 核实）。
- 检查：全仓扫描确认 `CommonBlockPanel` 仅出现在 §6.2 的 8 个白名单文件中。

### Phase 3：单测、AST 守护、环引用、Lint 与构建

依次运行（Windows PowerShell，独立步骤以 `;` 分隔并检查 `$LASTEXITCODE`）：

1. `npm run check`（`tsc --noEmit`）
2. `node --experimental-vm-modules --test tests/block-store.test.mjs tests/canvas-surface-bridge.test.mjs tests/navigation-overlay-coordinator.test.mjs tests/navigation-back-controller.test.mjs tests/infra-egret-boundary.test.mjs tests/ui-bridges.test.mjs`
3. `npm test`（含 `domain-read-models-lifecycle.test.mjs` 84 项、`ws-rpc-manager.test.mjs` 23/97 项、`internal-modules.test.mjs` 等全量守护）
4. `npm run testEgretCircleRef`
5. 针对本次改动文件的 `npx eslint <modified-files>`
6. `npm run build`（验证 `inlineConstantMaps` 与生产包无异常）

### Phase 4：真实 Chrome 4 场景 E2E 验收

> [!IMPORTANT]
> 按本机调试规则，执行 E2E 时优先使用 **`chrome-devtools-local` MCP**（连接 `http://127.0.0.1:9222`），不静默回退至内置 `browser` subagent。测试结束后停止临时预览服务。

| 场景 | 验证步骤 | 预期结果 |
| :-: | :--- | :--- |
| 1 | 在打开 Legacy 面板后通过 `DevTools` / 临时调试钩子触发 `AppSessions_BlockStore.acquireBlock` 并发叠加 2 层（含 1 个 keyed），按 `Escape` 与浏览器后退 | 遮罩显示栈顶文案；`Escape`/后退被拦截（无底层弹窗关闭或路由跳转）；逐层释放后恢复可交互 |
| 2 | 构造 `React overlay (seq=1) → Legacy modal (seq=2) → React overlay (seq=3)`（可通过控制台或测试入口调用 `NavigationStore.pushOverlay` 与 `GamePanels_Manager.openPanel`） | 仅顶层 `R2` 可见并响应 `Escape`/后退；`R2` 关闭后交还 `LM`；`LM` 关闭后 `R1` 恢复可见并响应关闭 |
| 3 | 从大厅/回放列表触发加载回放（或跨路由 `withBlock` 流程）观察 `LegacyScenePanelSync` 切场景瞬间 | 切换完成前 `CommonBlockPanel` 未被提前清掉；加载完成后准确释放，无永久锁屏 |
| 4 | 在活跃 `Block` 期间触发 `CommonErrorPanel`（`Top` 层） | 错误弹窗盖在 `Block` 之上且可被正常关闭，不发生死锁；关闭后若 `Block` 仍在则继续阻塞 |

### Phase 4 验收结果记录（2026-12-29）

- **关联提交与运行环境**：
  - 提交范围：`89cdbfe4`（设计文档）、`9a906955`（Phase 1：Core `BlockStore`、统一 `orderSeq`、跨栈仲裁）、`0f193c27`（Phase 2：Legacy 基础设施与全部 16 个业务调用点迁移）、`be2b593e`（Phase 3：单测与 `CommonBlockPanel` AST 守护）。
  - 浏览器与工具：`chrome-devtools-local` MCP（`http://127.0.0.1:9222`），`Chrome/159.0.0.0`（Windows x64）；零仓库源码 / `appsettings*.json` / `README.md` / 外部仓改动。
  - 服务配置：复用预存 Vite dev `http://127.0.0.1:5173/`、MySQL `3306` 与调试 Chrome `9222`；场景 3 临时启动本地 `Twgs.MainServer`（`dotnet run --no-build`，`ws://127.0.0.1:4000`），验收后临时启动 `vite preview`（`http://127.0.0.1:4173/`）进行生产包冒烟检查。
- **自动化基线验证（全部退出码 `0`）**：
  - `npm run check`（`tsc --noEmit`）：通过（`0` 错误）。
  - `npm test`：**921 / 921** 通过，`0` 失败、`0` 跳过（`151.99s`），覆盖 `BlockStore`、`CanvasSurfaceBridge`、`NavigationOverlayCoordinator`、`NavigationBackController`、`LegacyScenePanelSync`、`LegacyUiBridgeAdapter`/`AppUiBridge`、`GamePanels_Manager`、`CommonBlockPanel` 8 文件白名单 AST 守护及正负合成用例、`AppCore`、`DomainReadModelRegistry`（**84** 条目）与客户端 Push 监听（**97** 条唯一消息）。
  - `npm run testEgretCircleRef`：**7 / 7** 通过，`0` 失败（`9.71s`）。
  - `npm run build`（`tsc && vite build`）：成功（`2.57s`）；主要产物：`index-WllEQ9ac.js` `3.05 kB`（gz `1.48 kB`）、`board-DJo7Tv1l.js` `467.14 kB`（gz `125.23 kB`）、`legacy-CNukqOGv.js` `2,669.96 kB`（gz `396.87 kB`）、`core-CE0wY1in.js` `4,742.58 kB`（gz `674.16 kB`）。
- **场景 1（并发 2 层 `Block`：匿名 + keyed 去重、返回拦截、LIFO 回退与解锁，`p0e4a1-e2e`）**：
  - 打开底层 `CommonHelpPanel`（`legacyModalMaxOrderSeq: 4`）→ 申请匿名层 `Block-1 (Anon)`（`token: 1`, `orderSeq: 5`, `legacyBlockOrderSeq: 6`）→ 确认 `CommonBlockPanel` 位于 `activeLegacyForegroundPanelIds` 且**不在** `activeLegacyModalPanelIds` 内，`activeTopTarget: { kind: "block" }`。
  - 申请 `key: "e2e-key"` 的 `Block-2 (Keyed v1)`（`token: 2`），再以同 key 申请 `Block-2 (Keyed v2)`（`token: 3`, `orderSeq: 8`, `legacyBlockOrderSeq: 10`）；栈长度保持 `2`（原地去重刷新），调用过期 `release2Old()` 为 noop，运行面板文本稳定显示 `"Block-2 (Keyed v2)"` / `"Keyed v2 content"`，`shouldHoldInputGate: false`、`modalBlockerHeld: false`、`pointerBlocked: false`、`kbBlocked: false`（内联截图已核实遮罩覆盖底层面板）。
  - 依次触发真实 `Escape`、`window.TW_HANDLE_BACK_BUTTON()`（返回 `true`）与 `window.history.back()`（URL 未变、`sentinelState: "armed"`）：全部被 `Block` 拦截，双面板保持打开、路由保持 `Login`。
  - 调用 `releaseBlockByKey("e2e-key")` 返回 `true`（二次调用返回 `false`），遮罩原地 LIFO 回退为 `"Block-1 (Anon)"` / `"Layer 1 content"`；再次按真实 `Escape` 仍被拦截；释放 `Block-1`（二次调用幂等）后 `CommonBlockPanel` 关闭、`legacyBlockOrderSeq: 0`，此时按真实 `Escape` 顺利关闭底层 `CommonHelpPanel`（`legacyModalMaxOrderSeq: 0`）。
- **场景 2（`React overlay R1 → Legacy modal LM → React overlay R2` 跨栈嵌套与退栈）**：
  - `Escape` 退栈实测：`R1(seq=12)` 持 `InputGate`（`isOverlayYielded("e2e-r1"): false`）→ `LM(seq=13)` 压住 `R1`（`yieldReactOverlaysBelowSeq: 13`, `isOverlayYielded("e2e-r1"): true`, `activeTopTarget: { kind: "legacyModal", orderSeq: 13 }`, `modalBlockerHeld: false`）→ `R2(seq=14)` 重新持 `InputGate`（`isOverlayYielded("e2e-r2"): false`, `isOverlayYielded("e2e-r1"): true`, `activeTopTarget: { kind: "reactOverlay", overlayId: "e2e-r2", orderSeq: 14 }`）。连续 3 次真实 `Escape` 依次关闭：`R2`（交还 `LM`）→ `LM`（`legacyModalMaxOrderSeq: 0`, `R1` 恢复可见并重持 `InputGate`）→ `R1`（`activeTopTarget: { kind: "none" }`, `modalBlockerHeld: false`）。
  - `bringToFront` 与 `browserPopState` 实测：`R1b(15) → LM-b(16) → R2b(17)` 后第 1 次 `history.back()` 仅关 `R2b`；调用 `updateOverlay("e2e-r1b", { bringToFront: true })` 后 `R1b` 升至 `orderSeq: 18`（高于 `LM-b: 16`、`isOverlayYielded: false`、`modalBlockerHeld: true`），后续 2 次 `history.back()` 依次关闭 `R1b` → `LM-b`。另测普通 `R1c(19) → LM-c(20) → R2c(21)` 连续 3 次 `history.back()` 严格按 `R2c → LM-c → R1c` 退栈，URL 未变且 `sentinelState` 保持 `"armed"`。
- **场景 3（跨路由 `withBlock`、`LegacyScenePanelSync` 豁免、真实回放加载与登录重置）**：
  - 连接本地 `Twgs.MainServer` 并以游客账号静默登录进入 `Lobby`（`userId: 1000031`，未记录任何 Token 或密码）。
  - 跨路由 `withBlock`：`Lobby → RwReplayList → LobbyMenu(Spm) → Lobby` 每次路由同步后均确认 `CommonBlockPanel` 保持打开（`RwReplayList` 中 `legacyBlockOrderSeq: 29`，内联截图已核实遮罩覆盖回放列表与地图预览）；`withBlock` resolve 后干净释放（`hasActiveBlock: false`, `blockOpen: false`, `legacyBlockOrderSeq: 0`）。
  - 真实回放加载：在 `withBlock` 内拉取本地真实回放 `#1` 并执行 `await Helpers_GameFlow.gotoReplayWar(data, 1)`，进入 `ReplayWar` 场景且 `RwTopPanel` 打开瞬间 `midReplayBlockOpen: true`、`midReplayActive: true`；流程结束后自动关闭（`afterReleaseBlockOpen: false`, `afterReleaseLegacyBlockOrderSeq: 0`）。
  - 异常与登录重置：`withBlock` 跨路由后抛错（`"simulated load failure"`）仍释放遮罩（无锁屏）；同时持有普通与 `preserveOnLoginReset: true` 两个 `Block` 执行 `Helpers_GameFlow.gotoLogin()` 后，普通条目被清除、仅保留 `preserveOnLoginReset: true` 条目且释放后在 `Login` 页正常关闭；仅持普通 `Block` 执行 `resetRoute({ type: "Login" }, { isLoginReset: true, force: true })` 时在场景同步前即已清空 `BlockStore`（`entriesLen: 0`）并平滑关闭面板。
- **场景 4（`CommonErrorPanel` `Top` 层 Priority `0a` 穿透活跃 `Block` `0b`）**：
  - 依次打开 `CommonHelpPanel`（`seq: 80`）→ `CommonBlockPanel`（`seq: 82`）→ `UiBridges_AppUiBridge.showError(...)` 触发 `CommonErrorPanel`（`seq: 83`）：`yieldReactOverlaysBelowSeq: 83`，`activeLegacyModalPanelIds: ["CommonErrorPanel", "CommonHelpPanel"]`（不含 `CommonBlockPanel`），`activeTopTarget: { kind: "topErrorLegacy" }`，`shouldHoldInputGate: false`、`modalBlockerHeld: false`（内联截图已核实 `"Internal Error"` 弹窗位于 `Block` 之上）。
  - 分别通过真实 `Escape`、`window.history.back()` 与 `window.TW_HANDLE_BACK_BUTTON()`（返回 `true`）验证 3 次：每次均**仅关闭** `CommonErrorPanel`（`legacyTopErrorOrderSeq: 0`），`Block` 与底层 `CommonHelpPanel` 保持打开，`activeTopTarget` 恢复为 `{ kind: "block" }`。
  - 关闭错误弹窗后再次按真实 `Escape` 确认 `Block` 恢复拦截；释放 `Block`（`legacyBlockOrderSeq: 0`）后按真实 `Escape` 顺利关闭 `CommonHelpPanel`，终态归零（`activeTopTarget: { kind: "none" }`, `overlayCount: 0`, `hasActiveBlock: false`）。
  - Console 校验：全流程 **0** 条 JS / 应用运行期错误（仅存在切换本地服前默认远端 `wss://ws_legacy.tinywars.online/` 的 WebSocket 握手协议头错误记录）。
- **生产包 `vite preview` 冒烟（`p0e4a1-prod`, `http://127.0.0.1:4173/`）**：
  - 登录页 `<canvas>`（`1280x720`）正常渲染、loading 遮罩消失（内联截图已核实），**0** 条 JS / 应用运行期错误（仅预期的默认远端 `wss://ws_legacy.tinywars.online/` 握手错误 3 次）。
- **清理确认**：
  - 已关闭全部临时 Chrome 标签页（`32`/`33`），保留预存标签页 `4`。
  - 已停止全部临时后台服务（`Twgs.MainServer` `4000`/`11111`/`30001` 与 `vite preview` `4173`），确认端口已释放且保留预存 `3306`/`5173`/`9222`。
  - 三仓（`TinyWarsClientInVite`、`TinyWarsExternals`、`TinyWarsGameServerCs`）无临时脚本、截图或多余日志落盘；本次仅更新本文档并提交推送，未写任何密钥或 Token。
