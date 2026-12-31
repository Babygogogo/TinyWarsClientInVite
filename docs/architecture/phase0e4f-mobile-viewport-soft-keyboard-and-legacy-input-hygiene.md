# Phase 0E-4f：移动端软键盘视口保护与混跑期 Legacy `UiTextInput` 焦点收口设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4f**（100% 单仓纯前端 `TinyWarsClientInVite`、**零** `TinyWarsGameServerCs` / **零** `TinyWarsExternals` / **零** `CommonProto.proto` / **零** `langTextGenerator` / **零** `.exml` / **零** `AllSkins.json` / **零** `default.res.json` / **零** 三份 Barrel 改动 / **零** `package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts`、`GamePanels_Manager.ts`、根 `README.md` 改动）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-31 `/grill-me` 4 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（`TinyWarsClientInVite` `refactor_for_ui_2`：`ee280416` + `ce7780df` + `0f6ed195` + `11daa40e` + 本次 Phase 4 验收回写；`TinyWarsGameServerCs` `refactor_for_ui`：`50328c55` 零改动；`TinyWarsExternals` `refactor_for_ui`：`4ec80997e` 零改动；详见 §6）。
>
> **前置基线**：`0A`～`0E-4e`、`0D-1`～`0D-6d` 已全部完成（三仓工作区均干净）：
> - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`edd6ebe8`
> - `TinyWarsGameServerCs`（`refactor_for_ui`）：`50328c55`
> - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`
>
> **后续关联路线**：完成本单 Phase 1–4 并通过全部门禁与真机移动仿真 E2E 验收后，即可直接执行 `npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react` 启动 React-First 最小壳与首批垂直切片迁移；双仓零 Proto 的 `Phase 0D-6e`（`DisabledReactSlices`/`MinClientVersion` 运行期热重载、`/api/bootstrap` 维护态与公告、剩余高频低危限流放宽、长连接会话滑动续期、多标签自同步/推送止血及校验口径 Bug 修复）可并行或紧邻首批 React 切片灰度前收口。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（2 项）

基于 `TinyWarsClientInVite`（`edd6ebe8`）当前源码实测，在启动 React-First 最小壳并引入原生 React `<input>` / `<textarea>` 与移动端 Legacy 面板混跑前，仍存在以下 2 项确定性物理级隐患：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **移动端软键盘触发视口高度收缩导致 Egret 棋盘重排与镜头跳变** | [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L7-L8) `<meta name="viewport">` 缺少 `interactive-widget=resizes-visual`；[index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L35-L45) 设置 `html, body { height: 100dvh }` 与 `.egret-player { position: fixed; inset: 0 }`；[src/egret/Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L618-L649) 在 `.egret-player` 上挂载 `ResizeObserver`（回退 `window.resize`）→ `scheduleUpdateAllScreens()` → `updateAllScreens()` → `WebPlayer.updateScreenSize()`（[src/egret/Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2344-L2468)），仅在旧版 `canvas.userTyping` 为 `true` 时跳过（TinyWars `UiTextInput` 与未来 React `<input>`/`<textarea>` 均不会设置该标记） | Android 浏览器 / 微信 X5 / 老旧内核及 Android APK WebView（`TW_APK_INJECT`，`adjustResize`）在战局/地图编辑器聚焦 React `<input>` / `<textarea>` 弹出软键盘时，会保持宽度不变而骤缩 `.egret-player` 高度，触发 WebGL backing buffer 重建、`Stage.RESIZE` 与棋盘镜头偏移；同时也会连带扭曲 APK 下 `UiTextInput` 浮卡计算（[UiTextInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiTextInput.ts#L1313-L1334) 对 `canvasBounds.height` 乘 `0.3` / `0.55`）。 |
| 2 | **混跑期 Legacy `UiTextInput` 在移动端跳过 DOM `blur` 且缺跨栈退场触发，导致 `#TextInputContainer` 暗色遮罩与 `pointer-events: auto` 卡死** | [src/ui/components/UiTextInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiTextInput.ts#L76) 持有模块级 `_activeFocusedInput`；[L104-L131](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiTextInput.ts#L104-L131) 将 `#TextInputContainer.style.pointerEvents` 置为 `"auto"` 并添加 `.tw-mobile-input-active`；[L187-L198](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiTextInput.ts#L187-L198) 的 `_boundOnDomBlur` 在非 PC 端刻意 `if (!Helpers_Compatibility.isPc) return;`（防止收起软键盘时误关移动输入浮卡） | 混跑期间，当 React 阻塞弹窗 / React Block / TopError 挂至 `#tw-modal-root`（`z-index: 30`）、用户直接点击 `#tw-ui-root` / `#tw-modal-root` 内的 React 输入框/按钮、或混跑路由切离 Legacy 场景（`LegacyUiShell.clearHybridScene()`）时，活跃的 Legacy `UiTextInput` 不会被自动 `blur`，`#TextInputContainer` 会滞留在 `pointer-events: auto` 与暗色遮罩态。 |

### 1.2 已锁定决策表（2026-12-31，`1A / 2A / 3A / 4A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：范围边界** | **方案 A（极小收口，零 Barrel 改动）** | 仅收口 ① 移动端软键盘防棋盘重排；② 混跑期活跃 Legacy `UiTextInput` 自动 blur 收口。剪贴板统一 helper、`Helpers_ImageSource` 游戏小图标语义映射、React 侧 `uiScale` 均不纳入本单（按对应垂直切片按需落位）。 |
| **决策 2：移动端软键盘防棋盘重排策略** | **方案 A（CSS + JS 双保险）** | [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L7-L8) `<meta name="viewport">` 追加 `, interactive-widget=resizes-visual`；同时在 [src/egret/Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts) 自动 observer resize 链路增加「非 PC / APK / iPadOS 移动环境 + 可编辑 DOM 聚焦 + 宽不变（`Math.abs(w - lastW) <= 1`）且高收缩（`h < lastH - 1`）」暂缓守卫（转屏、高度回弹、显式 `updateAllScreens()` / `setScreenAdapterMode()` / `setStageScale()` / DPR 变化均放行），并在 `document` 捕获期 `focusout` 失焦后单次补刷收敛（跨输入框切换用 `relatedTarget` + 微任务复核防闪跳）。 |
| **决策 3：混跑期 Legacy `UiTextInput` 自动 blur 触发面** | **方案 A（3 路全覆盖，`LegacyUiShell` 统一托管）** | `Ui_Components_UiTextInput` 导出 `blurActiveInput(): boolean` 与 `hasActiveFocusedInput(): boolean`（且 `blur()` 仅在 `document.activeElement` 为空或指向自身 `domInput` 时调用 `domInput.blur()`，防误伤已获焦的 React 控件）；由 `LegacyUiShell.install()` 统一挂载并在 `uninstallForTest()` 对称卸载 3 路触发：① `Helpers_InputGate.subscribePointerBlocked(true)`；② `document` 捕获期 `focusin` 落入 `#tw-ui-root` 或 `#tw-modal-root`；③ `LegacyUiShell.clearHybridScene()` 与 `uninstallForTest()`。 |
| **决策 4：本轮交付边界** | **方案 A（仅落盘文档）** | 本轮仅创建本设计与实施文档，不修改任何业务源码或测试文件；按 4 个 Phase 编排并附完整测试矩阵与真实 Chrome（`chrome-devtools-local` MCP，`vite preview`）移动仿真 E2E 验收方案。 |

### 1.3 明确非目标与红线

- **零** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、`CommonProto.dll`、`src/proto/schema/`、`langTextGenerator`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json`、`.exml`、`AllSkins.json`、`default.res.json`、`package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts`、`src/gamePanels/Manager.ts`、根 `README.md` 改动。
- **零**三份 Barrel 改动（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts` 导出清单与顺序完全不变）。
- **保持 `src/egret/Web.ts` 为纯净引擎层**：严禁引入 `Helpers_Compatibility` 或任何 Core 模块，仅保留既有 `Egret_Egret`、`Egret_Sys`、`Egret_Lifecycle` 导入。
- **严格保持**：
  - `AppSessions_DomainReadModelRegistry` 注册总数 = **`84` 项**；
  - `KnownPanelOpenDataMap` = **`134` 项**；
  - 客户端 Push 监听器 = **`23` 文件 / `97` 条唯一消息**；
  - `CommonBlockPanel` AST 白名单 = **`8` 文件**；
  - `LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` AST 引用；
  - `scene-navigation-boundary.test.mjs` 的 `DIRECT_SCENE_PANEL_ALLOWLIST`（4 文件）与 **`40`** 个活跃 `Scene` 面板断言不变。
- **不修改** `utils/publisher/index.js` 依赖的 3 处 `index.html` 替换标记（`window.CLIENT_VERSION = "DEVELOP";`、`window.GAME_VERSION = "Legacy";`、`<title>TinyWars</title>`）。
- **不安装** `react` / `react-dom` / `tailwindcss` 或任何新 npm 包，不新增 `src/react/**`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件精确审计表、Tri-barrel/TDZ 核验、目标架构图与关键时序图

### 2.1 受影响文件精确审计表（100% 单仓 `TinyWarsClientInVite`）

| 类别 | 数量 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| 修改入口 HTML | 1 | [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L7-L8) | `<meta name="viewport">` 追加 `, interactive-widget=resizes-visual` |
| 修改 Board | 1 | [src/egret/Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L278-L290)（及 [L540-L740](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L540-L740)、[L2245-L2478](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2245-L2478)） | 新增纯 DOM 可编辑/软键盘环境判定 helper；`updateAllScreens(isFromViewportObserver)` 与 `WebMiscHelper` rAF 升级合并 + `document` 捕获期 `focusout` 单次补刷；`WebPlayer` 高度骤缩暂缓守卫 |
| 修改 Legacy | 2 | [src/ui/components/UiTextInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiTextInput.ts#L76)（及 [L104-L131](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiTextInput.ts#L104-L131)、[L442-L456](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiTextInput.ts#L442-L456)） | 导出 `hasActiveFocusedInput()`、`blurActiveInput()`（含孤儿 `#TextInputContainer` 兜底清理）；`blur()` 仅在 `document.activeElement` 为空或等于 `domInput` 时调用 `domInput.blur()` |
| | | [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L1-L26)（及 [L65-L239](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L65-L239)、[L330-L333](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L330-L333)） | 导入 `Helpers_InputGate` 与 `Ui_Components_UiTextInput`（仅函数体/回调内访问）；`install()` / `uninstallForTest()` / `clearHybridScene()` 统一托管 3 路自动 blur 触发 |
| 扩展/适配测试 | 4 + ≤3 | **扩展**：[tests/egret-web-hygiene.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-web-hygiene.test.mjs)、[tests/ui-text-input-mobile.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ui-text-input-mobile.test.mjs)、[tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs)、[tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs)<br>**按需适配合成 mock**：[tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs)、[tests/dom-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs)、[tests/egret-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-host.test.mjs) | 详见 §5.2 测试矩阵（注：另复跑 `tests/infra-egret-boundary.test.mjs`、`tests/egret-modules.test.mjs`、`tests/publisher.test.mjs` 作零回归校验） |

> [!NOTE]
> 三份 Barrel（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts`）、`src/stages/DomHost.ts`、`src/stages/StageManager.ts`、`src/stages/EgretHost.ts`、`src/gamePanels/Manager.ts`、`package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts` 均**零改动**。

### 2.2 Tri-barrel 导出顺序与零 TDZ 核验

以下导出行号均已在基线 `edd6ebe8` 仓内实测确认：

- [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts)：
  - L390：`export * as Helpers_InputGate from "./helpers/InputGate.ts";`
  - L498：`export * as Stages_DomHost from "./stages/DomHost.ts";`
- [src/internalBoard.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalBoard.ts)：
  - L10：`export * as Egret_Web from "./egret/Web.ts";`
- [src/internalLegacy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalLegacy.ts)：
  - L149：`export * as UiBridges_LegacyUiShell from "./uiBridges/LegacyUiShell.ts";`
  - L291：`export * as Ui_Components_UiTextInput from "./ui/components/UiTextInput.ts";`

**零 TDZ 与边界保证**：
- `src/egret/Web.ts`（`internalBoard.ts` L10）：**零新增模块导入**，继续保持仅导入 `Egret_Egret`、`Egret_Sys`、`Egret_Lifecycle`，天然零 TDZ。
- `src/ui/components/UiTextInput.ts`（`internalLegacy.ts` L291）：**零新增模块导入**，天然零 TDZ。
- `src/uiBridges/LegacyUiShell.ts`（`internalLegacy.ts` L149）：新增 `Helpers_InputGate`（Core L390）与 `Ui_Components_UiTextInput`（Legacy L291，**晚于** L149 导出）。**严禁在模块顶层读取 `Ui_Components_UiTextInput`**，必须仅在 `_blurActiveLegacyInputSafely()` 运行时函数体及事件回调闭包内访问，**零 TDZ**；同时保持零 `Stages_BoardRuntime` 与零 `Ui_Utils_UiSizerHelpers` AST 引用。

### 2.3 目标架构拓扑图与关键时序图

```mermaid
flowchart TD
    subgraph ViewportGuard["软键盘视口保护 (CSS + Egret 纯引擎层)"]
        HTML["index.html\n(interactive-widget=resizes-visual)"]
        RO["ResizeObserver / window.resize\n(isFromViewportObserver = true)"]
        EXPLICIT["DPR / setScreenAdapterMode / setStageScale\n(isFromViewportObserver = false)"]
        WMH["WebMiscHelper\n(pendingResizeIsFromObserver AND 合并\n+ document 捕获 focusout 微任务补刷)"]
        WP["WebPlayer.updateScreenSize\n(非 PC/APK/iPadOS + 可编辑聚焦\n+ |dw| <= 1 且 h < lastH - 1 -> 暂缓)"]
        HTML -.->|"阻止 H5 layout viewport 收缩"| RO
        RO --> WMH
        EXPLICIT --> WMH
        WMH --> WP
    end

    subgraph LegacyInputHygiene["混跑期 Legacy UiTextInput 自动 blur 收口"]
        IG["Helpers_InputGate\n(subscribePointerBlocked)"]
        FOCUS["document 捕获 focusin\n(#tw-ui-root / #tw-modal-root)"]
        SCENE["LegacyUiShell.clearHybridScene\n/ uninstallForTest"]
        LUS["UiBridges_LegacyUiShell\n(统一托管生命周期)"]
        UTI["Ui_Components_UiTextInput\n(blurActiveInput / 安全 blur 保护 React 焦点)"]
        TIC["#TextInputContainer\n(pointer-events: none + 移除暗遮罩)"]
        IG --> LUS
        FOCUS --> LUS
        SCENE --> LUS
        LUS --> UTI
        UTI --> TIC
    end
```

```mermaid
sequenceDiagram
    participant DOM as "Mobile / APK WebView"
    participant RO as "ResizeObserver / focusout"
    participant WMH as "WebMiscHelper"
    participant WP as "WebPlayer"

    Note over DOM,WP: "场景 A：移动端软键盘弹出 -> 切输入框 -> 转屏 -> 失焦收起"
    WP->>WP: "初始提交 _lastCommitted = (390, 844)"
    DOM->>DOM: "React <input A> 获焦，软键盘弹起 (390 x 480)"
    RO->>WMH: "scheduleUpdateAllScreens(true)"
    WMH->>WP: "updateScreenSize({ isFromViewportObserver: true })"
    WP->>WP: "移动环境 + 可编辑聚焦 + |dw|<=1 且 480 < 843"
    WP-->>WMH: "暂缓并标记 hasDeferredSoftKeyboardResize = true (零重排)"
    DOM->>DOM: "焦点从 <input A> 切换至 <input B>"
    RO->>WMH: "focusout(relatedTarget = <input B>)"
    WMH-->>WMH: "relatedTarget 可编辑 -> 直接忽略，防闪跳"
    DOM->>DOM: "用户横屏旋转 (844 x 390)"
    RO->>WMH: "scheduleUpdateAllScreens(true)"
    WMH->>WP: "updateScreenSize({ isFromViewportObserver: true })"
    WP->>WP: "|844 - 390| > 1 -> 立即放行转屏，更新 _lastCommitted = (844, 390)"
    DOM->>DOM: "关闭软键盘，focusout -> document.body"
    RO->>WMH: "focusout (relatedTarget 非可编辑)"
    WMH->>WMH: "微任务确认 !isActiveElementEditable()"
    WMH->>WMH: "hasDeferredSoftKeyboardResize = false"
    WMH->>WP: "scheduleUpdateAllScreens(false) -> 单次补刷收敛"
```

```mermaid
sequenceDiagram
    participant React as "React (#tw-ui-root / #tw-modal-root)"
    participant IG as "Helpers_InputGate"
    participant LUS as "LegacyUiShell"
    participant UTI as "UiTextInput"
    participant TIC as "#TextInputContainer"

    Note over React,TIC: "场景 B：移动端 Legacy UiTextInput 打开浮卡时被 React 抢占"
    UTI->>TIC: "pointer-events: auto + .tw-mobile-input-active"
    alt "路径 1：React 弹出 blocking 模态 / Block / TopError"
        React->>IG: "pushModalBlocker() -> isBlocked = true"
        IG-->>LUS: "subscribePointerBlocked(true)"
        LUS->>UTI: "blurActiveInput()"
    else "路径 2：用户直接点击 React 原生 <input> (已获得 document.activeElement)"
        React-->>LUS: "document 捕获 focusin (target 在 #tw-ui-root / #tw-modal-root 内)"
        LUS->>UTI: "blurActiveInput()"
    else "路径 3：混跑路由切离 Legacy 或壳层卸载"
        React->>LUS: "clearHybridScene() / uninstallForTest()"
        LUS->>UTI: "blurActiveInput()"
    end
    UTI->>UTI: "检查 document.activeElement !== domInput -> 跳过 domInput.blur() (不抢 React 焦点)"
    UTI->>TIC: "pointer-events: none + 移除 .tw-mobile-input-active + 卸载 visualViewport 监听"
    UTI-->>UTI: "派发 FocusOut 并清空 _activeFocusedInput"
```

---

## 3. 改造项 1：移动端软键盘视口保护（决策 2A）

### 3.1 [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L7-L8)

将第 7–8 行 `<meta name="viewport">` 更新为追加 `, interactive-widget=resizes-visual`（完整保留现有全部属性与其余 HTML / 样式 / 3 处 `utils/publisher/index.js` 替换标记不变）：

```html
  <meta name="viewport"
    content="width=device-width,initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-visual" />
```

### 3.2 [src/egret/Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts)

**严禁新增任何模块导入**（保持仅导入 `Egret_Egret`、`Egret_Sys`、`Egret_Lifecycle`）。

#### A. 纯引擎层内部辅助函数

```ts
const NON_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
    "button",
    "checkbox",
    "color",
    "file",
    "hidden",
    "image",
    "radio",
    "range",
    "reset",
    "submit",
]);
const EDITABLE_ROLES: ReadonlySet<string> = new Set([
    "textbox",
    "searchbox",
    "combobox",
    "spinbutton",
]);
const MAX_ACTIVE_SHADOW_DEPTH = 16;

interface EditableElementLike {
    tagName?           : unknown;
    type?              : unknown;
    disabled?          : unknown;
    readOnly?          : unknown;
    isContentEditable? : unknown;
    contentEditable?   : unknown;
    role?              : unknown;
    shadowRoot?        : { activeElement? : unknown } | null;
    getAttribute?      : ((name: string) => unknown) | undefined;
}

function _isEditableElement(target: unknown): boolean {
    if ((target == null) || (typeof target !== "object")) {
        return false;
    }
    const el = target as EditableElementLike;
    if (el.disabled === true) {
        return false;
    }

    const tagName = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
    if (tagName === "TEXTAREA") {
        return el.readOnly !== true;
    }
    if (tagName === "INPUT") {
        if (el.readOnly === true) {
            return false;
        }
        let rawType: unknown = typeof el.getAttribute === "function" ? el.getAttribute("type") : undefined;
        if ((typeof rawType !== "string") || (rawType.trim().length === 0)) {
            rawType = el.type;
        }
        const normalizedType = typeof rawType === "string" ? rawType.trim().toLowerCase() : "text";
        return !NON_TEXT_INPUT_TYPES.has(normalizedType);
    }

    if (el.isContentEditable === true) {
        return true;
    }
    let contentEditable: unknown = typeof el.getAttribute === "function" ? el.getAttribute("contenteditable") : undefined;
    if (contentEditable === undefined) {
        contentEditable = el.contentEditable;
    }
    if ((contentEditable === "") || (contentEditable === "true") || (contentEditable === "plaintext-only")) {
        return true;
    }

    let rawRole: unknown = typeof el.getAttribute === "function" ? el.getAttribute("role") : undefined;
    if ((typeof rawRole !== "string") || (rawRole.trim().length === 0)) {
        rawRole = el.role;
    }
    if (typeof rawRole === "string") {
        return EDITABLE_ROLES.has(rawRole.trim().toLowerCase());
    }
    return false;
}

function _getDeepActiveElement(): unknown {
    if (typeof document === "undefined") {
        return null;
    }
    let current: unknown = document.activeElement ?? null;
    for (let depth = 0; (current != null) && (typeof current === "object") && (depth < MAX_ACTIVE_SHADOW_DEPTH); ++depth) {
        const next = (current as EditableElementLike).shadowRoot?.activeElement ?? null;
        if ((next == null) || (next === current)) {
            break;
        }
        current = next;
    }
    return current;
}

function _isActiveElementEditable(): boolean {
    return _isEditableElement(_getDeepActiveElement());
}

function _isSoftKeyboardEnvironment(): boolean {
    if (Egret_Egret.Capabilities.isMobile) {
        return true;
    }
    if ((typeof window !== "undefined") && ((window as unknown as { TW_APK_INJECT? : unknown }).TW_APK_INJECT != null)) {
        return true;
    }
    if (typeof navigator !== "undefined") {
        const maxTouchPoints = typeof navigator.maxTouchPoints === "number" ? navigator.maxTouchPoints : 0;
        const userAgent      = typeof navigator.userAgent === "string" ? navigator.userAgent : "";
        if ((maxTouchPoints > 1) && /macintosh/i.test(userAgent)) {
            return true;
        }
    }
    return false;
}
```

#### B. `updateAllScreens` 与 `WebMiscHelper`

1. **`updateAllScreens(isFromViewportObserver: boolean = false): void`**（[L278-L290](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L278-L290)）：
   - 保持零参调用向后兼容（`Egret_Egret.updateAllScreens()` / `setScreenAdapterMode()` / `setStageScale()` 均默认 `false`，绝不被暂缓）。
   - 调用 `player?.updateScreenSize({ isFromViewportObserver : isFromViewportObserver });`。
2. **`WebMiscHelper` 新增静态状态与方法**（[L540-L740](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L540-L740)）：
   - 新增静态字段：
     ```ts
     private static pendingResizeIsFromObserver: boolean = false;
     private static hasDeferredSoftKeyboardResize: boolean = false;
     private static softKeyboardFocusOutListener: ((event: FocusEvent) => void) | null = null;
     private static pendingBlurCheckToken: number = 0;
     ```
   - 新增 `public static markSoftKeyboardResizeDeferred(): void`：设置 `WebMiscHelper.hasDeferredSoftKeyboardResize = true;`。
   - 更新 `scheduleUpdateAllScreens(isFromViewportObserver: boolean = false): void`：
     - 若 `pendingResizeRafId != null || pendingResizeTimerId != null`：**执行 `AND` 升级合并**——`WebMiscHelper.pendingResizeIsFromObserver = WebMiscHelper.pendingResizeIsFromObserver && isFromViewportObserver; return;`（确保 DPR 变化或失焦补刷等显式请求不会被已在队列中的 observer 回调降级）。
     - 否则记录 `WebMiscHelper.pendingResizeIsFromObserver = isFromViewportObserver;`；在 `flush()` 内部先取出 `const fromObserver = WebMiscHelper.pendingResizeIsFromObserver; WebMiscHelper.pendingResizeIsFromObserver = false;` 再调用 `updateAllScreens(fromObserver);`。
   - 更新 `startScreenWatchers(containers)`：
     - `ResizeObserver` 回调与 `window.resize` 回退监听改为调用 `WebMiscHelper.scheduleUpdateAllScreens(true);`。
     - `watchDevicePixelRatio()` 的 `onDprChange` 显式调用 `WebMiscHelper.scheduleUpdateAllScreens(false);`。
     - 在 `document`（若存在且具 `addEventListener`）捕获阶段挂载 `softKeyboardFocusOutListener`（`document.addEventListener("focusout", listener, true)`）：
       ```ts
       const onFocusOut = (event: FocusEvent): void => {
           if (!WebMiscHelper.hasDeferredSoftKeyboardResize || !WebMiscHelper.isRunning) {
               return;
           }
           if (_isEditableElement(event?.relatedTarget)) {
               return;
           }
           const generation = WebMiscHelper.screenWatcherGeneration;
           const token      = ++WebMiscHelper.pendingBlurCheckToken;
           void Promise.resolve().then(() => {
               if (
                   (generation !== WebMiscHelper.screenWatcherGeneration)
                   || (token !== WebMiscHelper.pendingBlurCheckToken)
                   || (!WebMiscHelper.isRunning)
                   || (!WebMiscHelper.hasDeferredSoftKeyboardResize)
                   || _isActiveElementEditable()
               ) {
                   return;
               }
               WebMiscHelper.hasDeferredSoftKeyboardResize = false;
               WebMiscHelper.scheduleUpdateAllScreens(false);
           });
       };
       ```
   - 更新 `stopScreenWatchers()`（并由 `resetForTest()` 自动调用）：
     - 若 `WebMiscHelper.softKeyboardFocusOutListener != null` 且 `document.removeEventListener` 可用，执行 `document.removeEventListener("focusout", listener, true)` 并置 `null`；
     - 自增 `WebMiscHelper.pendingBlurCheckToken`；
     - 复位 `WebMiscHelper.pendingResizeIsFromObserver = false;` 与 `WebMiscHelper.hasDeferredSoftKeyboardResize = false;`。

#### C. `WebPlayer` 高度骤缩暂缓守卫

1. 新增私有字段（[L2247-L2256](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2247-L2256)）：
   ```ts
   private _lastCommittedWidth: number | null = null;
   private _lastCommittedHeight: number | null = null;
   private _hasDeferredSoftKeyboardResize: boolean = false;
   ```
2. 新增私有判定方法：
   ```ts
   private _shouldDeferSoftKeyboardResize(width: number, height: number): boolean {
       return _isSoftKeyboardEnvironment()
           && _isActiveElementEditable()
           && (this._lastCommittedWidth != null)
           && (this._lastCommittedHeight != null)
           && (Math.abs(width - this._lastCommittedWidth) <= 1)
           && (height < (this._lastCommittedHeight - 1));
   }
   ```
3. 更新 `public updateScreenSize(options?: { readonly isFromViewportObserver?: boolean }): void`（[L2344-L2468](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2344-L2468)）：
   - 在完成 `boundingClientWidth > 0 && boundingClientHeight > 0` 与 `screenRect.top < 0` 裁剪校验之后：
     ```ts
     if (
         (options?.isFromViewportObserver === true)
         && this._shouldDeferSoftKeyboardResize(boundingClientWidth, boundingClientHeight)
     ) {
         this._hasDeferredSoftKeyboardResize = true;
         WebMiscHelper.markSoftKeyboardResizeDeferred();
         return;
     }
     ```
   - 在 `stageSize` 与 `canvasScaleX/Y` 全部合法之后、**`layoutSignature` 去重判断之前**（确保软键盘收起回弹至原尺寸命中相同签名时仍能清除暂缓标记）：
     ```ts
     this._lastCommittedWidth = boundingClientWidth;
     this._lastCommittedHeight = boundingClientHeight;
     this._hasDeferredSoftKeyboardResize = false;
     ```

---

## 4. 改造项 2：混跑期活跃 Legacy `UiTextInput` 自动 blur 收口（决策 3A）

### 4.1 [src/ui/components/UiTextInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiTextInput.ts)

1. 新增 2 个模块导出函数（紧邻 L76 `_activeFocusedInput` 或 `_deactivateTextInputContainer` L119 之后）：
   ```ts
   export function hasActiveFocusedInput(): boolean {
       return _activeFocusedInput != null;
   }

   export function blurActiveInput(): boolean {
       const active = _activeFocusedInput;
       if (active != null) {
           active.blur();
           return true;
       }

       const container = Stages_DomHost.getTextInputContainer();
       if (container != null) {
           const hasOrphanPointer  = container.style.pointerEvents === "auto";
           const hasOrphanBackdrop = Boolean(container.classList?.contains(MobileBackdropActiveClassName));
           if (hasOrphanPointer || hasOrphanBackdrop) {
               container.style.pointerEvents = "none";
               container.classList?.remove(MobileBackdropActiveClassName);
           }
       }
       return false;
   }
   ```
2. 调整 `public blur(): void`（[L442-L456](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/components/UiTextInput.ts#L442-L456)）：
   - 保护已转移至 React 控件的焦点，同时 **100% 兼容** 现有 mock DOM 单测（`document.activeElement == null`）：
     ```ts
     const domInput = this._getDomInput();
     if (domInput != null) {
         const activeElement = (typeof document !== "undefined") ? (document.activeElement ?? null) : null;
         if ((activeElement == null) || (activeElement === domInput)) {
             domInput.blur();
         }
     }
     ```
   - 其余流程（`_deactivateTextInputContainer(this)`、`_detachMobileViewportListeners()`、`_syncDomRenderAttrs()`、`_applyLabelVisible(true)`、`_syncLabelAndDispatchFocusOut(hadDispatchedFocusIn)`）完全不变。

### 4.2 [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)

1. 顶部 `../internalLegacy.ts` 导入追加 `Helpers_InputGate` 与 `Ui_Components_UiTextInput`（**严禁在模块顶层读取 `Ui_Components_UiTextInput`**，亦保持零 `Stages_BoardRuntime` 与零 `Ui_Utils_UiSizerHelpers`）。
2. 新增模块状态与辅助函数：
   ```ts
   let _unsubscribePointerBlocked: (() => void) | null = null;
   let _removeReactFocusInListener: (() => void) | null = null;

   function _blurActiveLegacyInputSafely(): void {
       Ui_Components_UiTextInput?.blurActiveInput?.();
   }

   function _isNodeInsideRoot(root: HTMLElement | null, target: EventTarget): boolean {
       if (root == null) {
           return false;
       }
       if (target === root) {
           return true;
       }
       return (typeof root.contains === "function") && root.contains(target as Node);
   }

   function _isEventTargetInsideReactRoots(target: EventTarget | null): boolean {
       if (target == null) {
           return false;
       }
       return _isNodeInsideRoot(Stages_DomHost.getUiRoot(), target)
           || _isNodeInsideRoot(Stages_DomHost.getModalRoot(), target);
   }
   ```
3. **`install()`**（[L120-L182](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L120-L182)）：
   - 订阅 `InputGate` 阻塞：
     ```ts
     _unsubscribePointerBlocked = Helpers_InputGate.subscribePointerBlocked(isBlocked => {
         if (isBlocked) {
             _blurActiveLegacyInputSafely();
         }
     });
     if (Helpers_InputGate.isPointerBlocked()) {
         _blurActiveLegacyInputSafely();
     }
     ```
   - 订阅 `document` 捕获期 `focusin`（防非阻塞 React 控件直接抢焦）：
     ```ts
     if ((typeof document !== "undefined") && (typeof document.addEventListener === "function")) {
         const onDocumentFocusIn = (event: FocusEvent): void => {
             if (_isEventTargetInsideReactRoots(event?.target ?? null)) {
                 _blurActiveLegacyInputSafely();
             }
         };
         document.addEventListener("focusin", onDocumentFocusIn, true);
         let isRemoved = false;
         _removeReactFocusInListener = () => {
             if (isRemoved) {
                 return;
             }
             isRemoved = true;
             if (typeof document.removeEventListener === "function") {
                 document.removeEventListener("focusin", onDocumentFocusIn, true);
             }
         };
     }
     ```
4. **`clearHybridScene()`**（[L330-L333](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L330-L333)）：
   - 在 `await UiBridges_LegacyScenePanelSync.clearScene();` **之前**调用 `_blurActiveLegacyInputSafely();`。
5. **`uninstallForTest()`**（[L184-L239](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L184-L239)）：
   - 对称摘除 `_unsubscribePointerBlocked` 与 `_removeReactFocusInListener`（先置 `null` 再调用），并调用 `_blurActiveLegacyInputSafely();`。

---

## 5. 分阶段施工计划、测试矩阵、关键陷阱清单与真实 Chrome E2E 验收方案

### 5.1 4 个 Phase 实施清单

- **Phase 1（软键盘视口保护）**：
  1. 检查三仓 `git status --short` 并保护无关改动。
  2. 修改 `index.html`（追加 `interactive-widget=resizes-visual`）。
  3. 修改 `src/egret/Web.ts`（纯 helper、`updateAllScreens`、`WebMiscHelper`、`WebPlayer`）。
- **Phase 2（混跑期 `UiTextInput` 自动 blur 收口）**：
  1. 修改 `src/ui/components/UiTextInput.ts`（`hasActiveFocusedInput`、`blurActiveInput`、`blur()` 焦点归属保护）。
  2. 修改 `src/uiBridges/LegacyUiShell.ts`（挂卸 3 路触发，严守零顶层 TDZ 与零 `Stages_BoardRuntime` / `Ui_Utils_UiSizerHelpers`）。
- **Phase 3（测试与 AST/产物守卫）**：
  1. 扩展 `tests/egret-web-hygiene.test.mjs`、`tests/ui-text-input-mobile.test.mjs`、`tests/legacy-runtime.test.mjs`、`tests/internal-modules.test.mjs`。
  2. 按需适配 `tests/app-core-bootstrap.test.mjs`、`tests/dom-host.test.mjs`、`tests/egret-host.test.mjs` 中 `LegacyUiShell` 的合成 `internalLegacy` mock。
- **Phase 4（全量门禁、产物校验、真机移动仿真 E2E 与验收回写）**：
  1. 运行：`npx eslint`（全部变动文件）、`npm run check`、`npm run testEgretCircleRef`、定向测试矩阵、全量 `npm test`、`npm run build`。
  2. 核验 `dist/index.html` 含 `interactive-widget=resizes-visual` 且 3 处 `utils/publisher/index.js` 替换标记完好。
  3. 使用 `chrome-devtools-local` MCP 在 `vite preview` + 移动视口仿真（`390×844@2x`）下执行 §5.4 3 场景冒烟验收。
  4. 回写本文档 §6 验收记录，复核三仓 `git status --short`。

### 5.2 精确测试矩阵

| 性质 | 测试文件 | 核心断言内容 |
| :-: | :--- | :--- |
| 扩展 | [tests/egret-web-hygiene.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/egret-web-hygiene.test.mjs) | ① 移动 UA / `TW_APK_INJECT` / iPadOS（`MacIntel` + `maxTouchPoints > 1`）+ `<input type="text">` / `<textarea>` / `contenteditable` / `role="textbox"` 在 `ResizeObserver` 高度骤缩（宽变化 `<= 1`）时暂缓重排并置暂缓标；② 非文本 `<input type="checkbox"|"range"|"button">` 与 `disabled`/`readOnly` 不暂缓；③ PC 不暂缓；④ 横竖屏旋转（宽变化 `> 1`）与高度回弹不暂缓；⑤ 显式 `updateAllScreens()` 与 DPR 变化不暂缓，且待决 rAF 执行 `AND` 升级合并（observer 回调不得降级显式请求）；⑥ `focusout` 且 `relatedTarget` 可编辑时保持暂缓不闪跳，失焦至非可编辑元素后微任务单次补刷收敛；⑦ `stopScreenWatchers()` / `resetForTest()` 摘除 `focusout` 监听并清零全部标志。 |
| 扩展 | [tests/ui-text-input-mobile.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ui-text-input-mobile.test.mjs) | ① 移动与 PC 下 `hasActiveFocusedInput()` / `blurActiveInput()` 正确清理 `_activeFocusedInput`、将 `#TextInputContainer.style.pointerEvents` 复位 `"none"`、移除 `.tw-mobile-input-active`、卸载 `visualViewport` 监听、派发 `FocusOut` 且空闲时幂等返回 `false`；② 当 `document.activeElement` 已指向其他 DOM 节点（模拟 React 输入框）时不调用 `domInput.blur()`（不抢 React 焦点），而 `document.activeElement == null` 时仍调用以兼容既有单测；③ 孤儿 `#TextInputContainer`（无 `_activeFocusedInput` 但残留 `"auto"` / `.tw-mobile-input-active`）被兜底清除。 |
| 扩展 | [tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs) | ① `LegacyUiShell.install()` 正确接通 3 路触发：`InputGate.pushPointerBlocker()` / `pushModalBlocker()`、`document` 捕获期 `focusin` 落入 `#tw-ui-root` 或 `#tw-modal-root`（忽略 `#TextInputContainer` 与 `document.body`）、以及 `clearHybridScene()`；② `uninstallForTest()` 对称卸载两项监听并调用 `blurActiveInput()`，后续阻塞与 `focusin` 不再触发。 |
| 扩展 | [tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs) | 在 `dist/index.html` 标记断言列表中追加 `"interactive-widget=resizes-visual"`，并校验源 `index.html` 包含该声明。 |
| 按需适配 | `tests/app-core-bootstrap.test.mjs`<br>`tests/dom-host.test.mjs`<br>`tests/egret-host.test.mjs` | 若其合成 `internalLegacy` mock 直接加载 `LegacyUiShell.ts`，补齐 `Helpers_InputGate`（`subscribePointerBlocked`、`isPointerBlocked`）与 `Ui_Components_UiTextInput`（`blurActiveInput`）最小 stub。 |
| 零回归复跑 | `tests/infra-egret-boundary.test.mjs`、`tests/egret-modules.test.mjs`、`tests/publisher.test.mjs` | 确认 `LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers`、`src/egret/` 零非法依赖、`publisher` 替换规则全绿。 |

### 5.3 关键陷阱清单

1. **合成 `internalLegacy` mock 缺口**：`tests/legacy-runtime.test.mjs`、`tests/app-core-bootstrap.test.mjs`、`tests/dom-host.test.mjs`、`tests/egret-host.test.mjs` 中直接链接 `LegacyUiShell.ts` 的测试 harness 须补充 `Helpers_InputGate`（`subscribePointerBlocked` / `isPointerBlocked`）与 `Ui_Components_UiTextInput`（`blurActiveInput`）stub。
2. **`UiTextInput.blur()` 兼容既有 `blurCount` 断言**：当 `document.activeElement == null`（如 Node mock DOM）时必须仍调用 `domInput.blur()`；仅在 `document.activeElement` 为另一非空节点时跳过。
3. **`src/egret/Web.ts` 保持纯引擎层**：严禁引入 `Helpers_Compatibility` 或任何 Core 模块，确保 `tests/egret-modules.test.mjs` 与零循环引用门禁不受影响。
4. **`scheduleUpdateAllScreens` 优先级升级语义**：若待决 rAF 为 `observer` 触发，期间又来了 `DPR` 变化或失焦补刷（`false`），必须用 `&&` 升级为 `false`，不得被降级吞掉。
5. **`LegacyUiShell.ts` TDZ 与 AST 守卫**：`Ui_Components_UiTextInput` 导出晚于 `LegacyUiShell`，绝不可在模块顶层访问；同时绝不引入 `Stages_BoardRuntime` / `Ui_Utils_UiSizerHelpers` 引用。

### 5.4 真实 Chrome（`chrome-devtools-local` MCP，`vite preview`）移动端仿真 E2E 验收方案

1. **场景 1（`dist/index.html` 与 Meta 核验）**：启动 `npm run preview`，确认 `<meta name="viewport">` 含 `interactive-widget=resizes-visual`，控制台零报错，加载层正常退出。
2. **场景 2（移动 `390×844@2x` 软键盘高度收缩保护）**：模拟移动 UA 与 `390×844@2x` 视口，在页面注入临时 React `<input type="text">` 并聚焦，将 `.egret-player` 高度模拟压缩至 `480px`（宽维持 `390px`）：确认 `<canvas>` 像素宽高与 `Stage` 逻辑尺寸保持稳定（零重排）；将视口旋转至 `844×390` 确认立即更新；切回 `390×844` 并失焦确认收敛，清理临时注入节点。
3. **场景 3（混跑期 Legacy `UiTextInput` 自动 blur）**：在移动仿真下打开任意含 Legacy `UiTextInput` 的面板（如登录/账号输入），触发移动输入浮卡使 `#TextInputContainer` 进入 `pointer-events: auto` 与 `.tw-mobile-input-active`；分别验证：① 通过 `#tw-modal-root` 注入 `<input>` 并聚焦；② 触发阻塞锁（`InputGate`）：均立即清除 `#TextInputContainer` 的 `pointer-events: auto` 与 `.tw-mobile-input-active`，且 `#tw-modal-root` 内 `<input>` 保持焦点不被抢走。

---

## 6. Phase 4 验收结果记录（2026-12-31）

- [x] Phase 1：`index.html` `interactive-widget=resizes-visual` + `src/egret/Web.ts` 软键盘暂缓与失焦补刷（Client `ce7780df`）
- [x] Phase 2：`src/ui/components/UiTextInput.ts` `hasActiveFocusedInput` / `blurActiveInput` / 安全 `blur()` + `src/uiBridges/LegacyUiShell.ts` 3 路自动 blur 挂卸（Client `0f6ed195`）
- [x] Phase 3：扩展 4 份测试 + 按需适配 `LegacyUiShell` 合成 mock（Client `11daa40e`）
- [x] Phase 4 门禁：`npx eslint`（变动文件 diff 零新增报错，详见下述既有报错说明）、`npm run check`、`npm run testEgretCircleRef`、定向 10 文件测试矩阵、全量 `npm test`、`npm run build` 全绿
- [x] `dist/index.html` 标记与 `utils/publisher/index.js` 兼容校验通过（含 `dist/assets/*.js` 与 4 份 V3 hidden `.js.map` 核验）
- [x] 真实 Chrome（`chrome-devtools-local` MCP，`vite preview` + `vite dev`）3 场景移动仿真 E2E 验收通过
- [x] 三仓 `git status --short` 核验（仅 Client 含预期文档改动，Server / Externals 零改动）

### 实测明细

- **单仓提交基线（零 `TinyWarsGameServerCs` / `TinyWarsExternals` / `CommonProto.proto` / 根 `README.md` 改动）**：
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`ee280416`（设计文档落盘）、`ce7780df`（Phase 1）、`0f6ed195`（Phase 2）、`11daa40e`（Phase 3）及本次 Phase 4 验收回写。
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`50328c55`（工作区干净，零改动）。
  - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`（工作区干净，零改动）。
- **自动化门禁与测试结果（`TinyWarsClientInVite`）**：
  - `npx eslint`（9 个 Phase 0E-4f 变动 JS/TS 文件，`index.html` 除外）：7 / 9 文件 exit `0`（`0` errors，`0` warnings）；`src/ui/components/UiTextInput.ts`（L399–423 `@typescript-eslint/no-unused-expressions` 与 L1158–1181 `max-statements-per-line`，共 `31` 处）及 `tests/dom-host.test.mjs`（L140 `legacyModalBackReleaseCount` 未使用，`1` 处）合计 `32` 处为 Phase 0E-4f 未触碰的既有代码报错（`0` warnings）；对照 `git diff ee280416..HEAD`，全部 Phase 0E-4f 新增/修改行均 **`0` errors、`0` warnings**。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` errors）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`0` 失败，`0` 取消，`0` 跳过，`8864.78 ms`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3237` modules transformed，`2.20s`；仅含既有 `chunkSizeWarningLimit` 提示，**`0`** 条 Vite / Rolldown sourcemap 警告）。
  - 定向 10 文件测试矩阵（`egret-web-hygiene`、`ui-text-input-mobile`、`legacy-runtime`、`internal-modules`、`app-core-bootstrap`、`dom-host`、`egret-host`、`infra-egret-boundary`、`egret-modules`、`publisher`）：exit `0`，**165 / 165** 通过（`0` 失败，`0` 取消，`0` 跳过，`50336.32 ms`）。
  - 全量 `npm test`：exit `0`，**1119 / 1119** 通过（`0` 失败，`0` 取消，`0` 跳过，`203401.57 ms`）；关键不变量确认：`DomainReadModelRegistry` = **`84`**、`KnownPanelOpenDataMap` = **`134`**、客户端 Push 监听器 = **`97`** 条唯一消息、`CommonBlockPanel` AST 白名单 = **`8`** 文件、`LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers`。
- **`dist/` 产物、Hidden SourceMap 与 `utils/publisher/index.js` 核验**：
  - `dist/index.html`：`<meta name="viewport">` 含 `interactive-widget=resizes-visual`；3 处 `utils/publisher/index.js` 替换标记（`window.CLIENT_VERSION = "DEVELOP";`、`window.GAME_VERSION = "Legacy";`、`<title>TinyWars</title>`）各精确出现 `1` 次；内存调用 `publisher.patchIndexHtml`（`clientVersion: "26.1231.1200"`、`gameVersion: "Legacy"`、`gameName: "TinyWars Test"`）成功且保留 `interactive-widget=resizes-visual`；`0` 处 `.js.map` 引用；`<link>` 仅含 2 条 `favicon.ico`（`0` 个 `board-` / `legacy-` / `AllSkins-` 预载）。
  - `dist/assets/*.js`（5 份，均 `0` 处 `sourceMappingURL=`）：
    - `rolldown-runtime-XKyaHtl9.js`（`726 B`，`hashedAllSkins: []`，`literalAllSkins: 0`）
    - `index-_33IGafo.js`（`5,095 B`，`hashedAllSkins: []`，`literalAllSkins: 0`）
    - `core-COBaVh4Q.js`（`5,027,052 B`，`hashedAllSkins: []`，`literalAllSkins: 0`）
    - `board-CRn2Z4al.js`（`516,352 B`，`hashedAllSkins: []`，`literalAllSkins: 1`）
    - `legacy-DKaZSipp.js`（`2,715,085 B`，唯一引用哈希资源 `/assets/AllSkins-BTNAzpvL.json`）
  - `dist/assets/*.js.map`（4 份，均通过 JSON 解析且 `version === 3`、`sources > 0`、`mappingsLen > 0`）：
    - `index-_33IGafo.js.map`（`10,202 B`，`2` sources，`mappingsLen: 2478`）
    - `board-CRn2Z4al.js.map`（`2,123,948 B`，`52` sources，`mappingsLen: 564081`）
    - `legacy-DKaZSipp.js.map`（`10,523,973 B`，`417` sources，`mappingsLen: 2483198`）
    - `core-COBaVh4Q.js.map`（`23,101,393 B`，`2710` sources，`mappingsLen: 5670508`）
- **真实 Chrome（`chrome-devtools-local` MCP）双阶段移动端仿真 E2E 验收**（均在导航前配置 Android Pixel 7 移动 UA + `390×844@2x, mobile, touch`）：
  - **Stage A — `vite preview` 生产包**（`http://127.0.0.1:4173/`，`isolatedContext: "phase0e4f-preview"`，tab `89`）：
    - 场景 1（Meta 与启动）：`<meta name="viewport">` 含 `interactive-widget=resizes-visual`；`#outLoadingLayer` 正常退出；`<canvas>` `780×1688`（CSS `390×844`，`matrix(0.5, 0, 0, 0.5, 0, 0)`，截图核验 `UserLoginPanel`）；`AllSkins-BTNAzpvL.json`（`reqid=12`）在 `legacy-DKaZSipp.js`（`reqid=7`）之后加载；`0` 个 `.map` 请求、`0` 个失败本地资源请求、`0` 个 JS 运行时错误（仅生产 `ws_legacy.tinywars.online` 跨域 `/api/bootstrap` CORS 与 `wss://` 握手 `Sec-WebSocket-Protocol` 预期报错）。
    - 场景 2（软键盘防重排 + 转屏 + `focusout` 补刷）：向 `#tw-ui-root` 注入并聚焦临时 `<input>` 后将 `.egret-player` 高度压至 `480px`（宽维持 `390px`）→ `<canvas>` 维持 `780×1688`（CSS `390×844`，零重排）；恢复高度并旋转至横屏 `844×390`（保持聚焦）→ 立即更新为 `1688×780`（CSS `844×390`）；切回竖屏 `390×844` → 聚焦态压缩至 `760px` 仍暂缓 `780×1688` → `input.blur()` 触发 `focusout` 补刷立即更新为 `780×1520`（CSS `390×760`）→ 恢复 `100%` 收敛回 `780×1688`（CSS `390×844`）。
    - 场景 3 ①（Legacy `UiTextInput` 移动浮卡 → `#tw-modal-root` 抢焦）：点击 `UserLoginPanel` 账号输入框（`[210, 420]`）触发真实移动输入浮卡（`pointerEvents: "auto"`、`.tw-mobile-input-active: true`、`cardDisplay: "flex"`、`activeElement: .tw-mobile-input-field`，截图核验暗遮罩与 `.tw-mobile-input-card`）；在 `#tw-modal-root` 注入 `<input>` 并 `.focus()` 后立即复位为 `pointerEvents: "none"`、`.tw-mobile-input-active: false`、`cardDisplay: "none"`，且 `document.activeElement` 保持为 `#__tw_e2e_modal_input`。
  - **Stage B — `vite dev` 在线模块内部状态验证**（`http://127.0.0.1:5180/`，`isolatedContext: "phase0e4f-dev"`，tab `90`，动态导入 `/src/internalLegacy.ts`，零仓库改动）：
    - 环境确认：`Egret_Egret.Capabilities.isMobile === true`、`Helpers_Compatibility.isPc === false`。
    - 场景 2（`player.stage` 逻辑尺寸 + `hasDeferredSoftKeyboardResize`）：基线 `player 390×844` / `stage 960×2078` / `canvas 780×1688` / `hasDeferredSoftKeyboardResize: false` → 聚焦压缩至 `480px` 保持 `stage 960×2078`、`canvas 780×1688`、`hasDeferredSoftKeyboardResize: true` → 聚焦横屏 `844×390` 立即更新为 `stage 1168×540`、`canvas 1688×780`、`hasDeferredSoftKeyboardResize: false` → 回竖屏聚焦压缩至 `760px` 保持暂缓（`hasDeferredSoftKeyboardResize: true`）→ `input.blur()` 单次补刷为 `stage 960×1870`、`canvas 780×1520`、`hasDeferredSoftKeyboardResize: false` → 恢复 `100%` 收敛回 `stage 960×2078`、`canvas 780×1688`。注：核验时 `Stages_StageManager.getStage()` 返回 `undefined`，故直接读取 `player.stage` 观测逻辑尺寸。
    - 场景 3 ① & ②（`hasActiveFocusedInput` + `Helpers_InputGate`）：① `#tw-modal-root` `<input>` `.focus()` 将 `hasActiveFocusedInput / pointerEvents / .tw-mobile-input-active` 由 `true / "auto" / true` 立即复位为 `false / "none" / false` 并保留 `#__tw_dev_modal_input` 焦点；②a `Helpers_InputGate.pushModalBlocker()` 与 ②b `Helpers_InputGate.pushPointerBlocker()` 均立即将三项状态由 `true / "auto" / true` 复位为 `false / "none" / false`（释放锁正常）。全程 `0` 个 JS 运行时错误（仅生产 `ws_legacy.tinywars.online` 预期 CORS/WS 报错）。
- **红线与清理确认**：
  - `git diff --stat ee280416..HEAD -- src/internal.ts src/internalBoard.ts src/internalLegacy.ts src/gamePanels/Manager.ts package.json tsconfig.json eslint.config.ts vite.config.ts README.md src/proto/schema src/lang/TextType.ts src/assets/resource/AllSkins.json src/assets/resource/default.res.json` 完全为空。
  - 已关闭临时 Chrome 标签页 `89` 与 `90`（保留预存标签页 `4`），已停止本次临时启动的 `vite preview`（`4173`）与 `vite dev`（`5180`）后台任务；三仓均无临时文件残留。
