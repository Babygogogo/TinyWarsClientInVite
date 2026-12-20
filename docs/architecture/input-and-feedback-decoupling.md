# TinyWars 输入隔离与全局反馈解耦技术规格书

> **文档用途**：本文档为 TinyWars **无 React 前置阶段**「`FloatText` 全局反馈收口、浏览器全局 DOM / `Compatibility` 边界下沉、`PointerInput` 输入隔离增强、补建基线 `vite.config.ts`」的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖）。后续任意开发会话只需结合仓库根目录 `AGENTS.md` 与 `.agents/skills/tinywars-local-dev` 阅读本文档，即可按里程碑 **M1–M4** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 生成管线或旧 `.exml` 皮肤）。
>
> **范围边界**：
> - **纳入范围**：
>   1. `FloatText` 全局反馈收口：`src/FloatText.ts` 改为纯门面转发，原 Egret 渲染抽离至 `src/uiBridges/LegacyFloatText.ts`，并由 `src/uiBridges/LegacyUiBridgeAdapter.ts` 接入；
>   2. 浏览器全局 DOM / `Helpers_Compatibility` 边界下沉：`index.html` 的 `touch-action: none` 下沉到 `.egret-player`；`contextmenu` 拦截从 `document`（`src/helpers/Compatibility.ts`）下沉到 `_canvas`（`src/helpers/PointerInput.ts`）；`preventBrowserBack` 改为 `AppCoreBootstrapOptions` / `Compatibility.init` 的可卸载开关（默认 `false`，`LegacyUiShell` 显式传 `true`）；
>   3. `Helpers_PointerInput` 输入隔离与生命周期增强：新增零 Egret 的独立门禁模块 `src/helpers/InputGate.ts`（`pushPointerBlocker` / `isPointerBlocked` / `subscribePointerBlocked` / `pushModalBlocker` / `resetForTest`）；`src/helpers/PointerInput.ts` 订阅该门禁、补全 `pointerleave` 清理 hover 与 cursor、`window` `pointerup`/`pointercancel` 兜底释放画布外松手的 press、`window.blur`/`GameHidden`/blocked 强制释放全部活跃态、`disable()` 与 `resetForTest()` 支持，以及升级 `tests/infra-egret-boundary.test.mjs` AST 守卫；
>   4. 补建极简基线 `vite.config.ts`（显式 `defineConfig`，固化 `outDir: "dist"` 等价行为，确保与 `utils/publisher/index.js` 对 `dist/index.html` 的正则替换 100% 兼容）。
> - **明确不纳入范围**：
>   - 不引入 React / Tailwind 及其 Vite 插件；
>   - 不批量替换 170 个旧 UI 文件中的 764 处 `FloatText.show` / `FloatText.showLang` 调用，也不批量迁移 1,728 处直接打开 `Common*Panel` 的旧面板调用（后者后续由 `UiBridges_PanelOverrideRegistry` 按 `panelId` 接管）；
>   - 不改动 `src/ui/components/UiTextInput.ts`、`#TextInputContainer`、`#TransparentTouchLayer` 既有行为；
>   - 不新增 `@/` 路径别名，不改动 `tsconfig.json` `paths` 或 `tests/module-loader.mjs`，不配置 Vite 8 手工 `manualChunks`；
>   - 不涉及 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals`。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

以下 7 条核心不变量已对齐完毕，编码期间必须全程严格遵守：

1. **全局 Toast 唯一出口（零遗漏、零循环递归）**：
   - `src/FloatText.ts` 的 `show(text)` / `showLang(langTextType)` 改为纯转发至 `UiBridges_AppUiBridge.showToast` / `showToastLang`。
   - 原 Egret `UiFloatText` 渲染逻辑迁移至 `src/uiBridges/LegacyFloatText.ts`，**仅**供 `UiBridges_LegacyUiBridgeAdapter` 调用。
   - 无需触碰 170 个旧 UI 文件（764 处调用），未来 React 只需调用 `AppUiBridge.patchHandler({ showToast, showToastLang })` 即可 100% 接管全部 Toast，且绝不发生 `FloatText -> AppUiBridge -> LegacyUiBridgeAdapter -> FloatText` 递归死循环。
   - `tests/infra-egret-boundary.test.mjs` 继续禁止核心/边界模块直接引用 `FloatText`、`*_FloatText`，并明确覆盖 `UiBridges_LegacyFloatText`。
2. **`touch-action` 与 `contextmenu` 下沉至画布域**：
   - `index.html` 将 `touch-action: none` 从 `html, body` 移除，改为 `.egret-player { touch-action: none; }`。
   - `document` 级 `contextmenu` 拦截从 `src/helpers/Compatibility.ts` 移除，下沉到 `src/helpers/PointerInput.ts` 的 `_canvas` 监听器中。
   - Legacy 模式全屏画布交互体验完全等价；未来 React DOM 区域与 `<input>` / `<textarea>` 恢复原生滚动、文字选择与右键菜单。
3. **`preventBrowserBack` 可开关、可卸载、React-First 默认关闭**：
   - 对齐 `AppSessions_AppCore.bootstrap` 中 `requireUiReadyForLobby`（默认 `false`）的范式，`AppCoreBootstrapOptions` 与 `Compatibility.init()` 均新增 `preventBrowserBack?: boolean`（**默认 `false`**）。
   - `UiBridges_LegacyUiShell.startLegacyApp()` 显式传入 `preventBrowserBack: true` 以维持现网防误退行为。
   - `enablePreventBrowserBack()` 必须幂等（重复调用不重复 `pushState` 或重复绑定 `popstate`），并返回幂等释放函数；`Compatibility` 同时提供 `disablePreventBrowserBack()` 与 `resetForTest()`。
4. **Pointer Blocker 零 Egret 独立门禁**：
   - 新建纯 TypeScript 模块 `src/helpers/InputGate.ts`，零 `Egret_*`、零 `Stages_*`、零 `Ui_*`、零 DOM 依赖。
   - 将 `'src/helpers/InputGate.ts'` 加入 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_EXACT`，并将 `'src/keyboard/'` 加入 `BOUNDARY_PREFIXES`，由 AST 守卫永久锁定键鼠双门禁零 Egret / UI 宿主依赖。
   - 即使在 `EgretHost.boot()` / `PointerInput.enable()` 之前调用 `InputGate.pushPointerBlocker()` / `pushModalBlocker()`，后续画布启用时也必须正确识别处于 blocked 状态。
5. **画布输入屏蔽的原子性清理**：
   - 当 `InputGate.isPointerBlocked()` 从 `false -> true`，或触发 `window.blur` / `"GameHidden"` 时，`PointerInput` 必须立即执行 `cancelAllActivePointers()`：
     1. 对所有活跃 press 派发 `ReleaseOut`；
     2. 对所有活跃 hover 派发 `HoverOut`；
     3. 清空 `PointerHoverObjectDict`、`PointerPressObjectDict`、`PointerPressStatusDict` 与 `_mouseX` / `_mouseY`；
     4. 将 `_canvas.style.cursor` 复位为 `"auto"`。
   - 处于 `isPointerBlocked() === true` 期间，忽略 `_canvas` 上的 `wheel`、`pointerdown`（含右键 `e.button === 2` 派发的 `MouseRightButtonClicked`）、`pointermove`、`pointerup`、`pointercancel`、`touchend` 及 `updateMouseStyle()`。
6. **温和离画布拖拽语义（不误断拖、不卡死触点）**：
   - `_canvas` 收到 `pointerleave` 时，**仅**清理该 `pointerId` 的 hover（派发 `HoverOut`）、清空 `_mouseX` / `_mouseY` 并重置 `_canvas.style.cursor = "auto"`，**不**清理活跃 press，确保 PC 拖拽地图掠过上层 React HUD 边缘时不断拖。
   - 同时在 `window` 注册 `pointerup` / `pointercancel` 兜底：当 `e.button !== 2`、`e.target !== _canvas` 且 `PointerPressObjectDict` 中存在该 `e.pointerId` 时，取出并先删除活跃 press/status，再派发 `ReleaseOut`，保证在画布外或浏览器外松手时 `UiZoomableComponent._onTouchReleaseOutside` 必能收到清理信号，绝不残留卡死触点。
7. **极简基线 `vite.config.ts` 与发布脚本 100% 兼容**：
   - `npm run build` 产出的 `dist/index.html` 必须保留 `window.CLIENT_VERSION`、`window.GAME_VERSION`、`<title>TinyWars</title>`，确保 `utils/publisher/index.js`（`buildAndCopy.bat`）正则替换完全兼容。
   - `vite.config.ts` 严格遵守 `eslint.config.ts` 代码风格规则。

---

## 2. 总体架构与数据/事件流图

### 2.1 模块依赖与输入/反馈边界

```mermaid
flowchart LR
    subgraph LegacyUi["旧 UI 调用方 (零改动)"]
        OldPanels["170 个旧 UI 文件\n(764 处 FloatText 调用)"]
        ZoomComp["UiZoomableComponent\n(依赖 ReleaseOut / HoverOut)"]
    end

    subgraph HeadlessCore["Headless 核心域 (零 Egret_* / 零 UI)"]
        FloatFacade["FloatText.ts\n(纯门面转发)"]
        AppBridge["UiBridges_AppUiBridge\n(showToast / showToastLang)"]
        InputGate["Helpers_InputGate\n(pushPointerBlocker / pushModalBlocker)"]
        KbMgr["Keyboard_KbManager\n(pushBlocker)"]
        Compat["Helpers_Compatibility\n(preventBrowserBack?: boolean)"]
        AppCore["AppSessions_AppCore\n(bootstrap options)"]
    end

    subgraph LegacyAdapter["Legacy 适配层"]
        LegacyShell["UiBridges_LegacyUiShell\n(preventBrowserBack: true)"]
        LegacyAdapterMod["UiBridges_LegacyUiBridgeAdapter"]
        LegacyFloat["UiBridges_LegacyFloatText\n(原 Egret UiFloatText 渲染)"]
    end

    subgraph CanvasHost["Egret 画布域"]
        Canvas["Egret Canvas (.egret-player)\n(touch-action: none + contextmenu)"]
        PointerInput["Helpers_PointerInput\n(enable / disable / cancelAllActivePointers)"]
    end

    subgraph FutureReact["未来 React 壳"]
        ReactToast["React Toast\n(AppUiBridge.patchHandler)"]
        ReactModal["React Modal\n(InputGate.pushModalBlocker)"]
    end

    OldPanels --> FloatFacade
    FloatFacade --> AppBridge
    LegacyAdapterMod -->|"setHandler"| AppBridge
    LegacyAdapterMod --> LegacyFloat
    ReactToast -.patchHandler.-> AppBridge

    LegacyShell -->|"preventBrowserBack: true"| AppCore
    AppCore --> Compat
    InputGate --> KbMgr
    ReactModal -.pushModalBlocker.-> InputGate
    PointerInput -->|"subscribePointerBlocked"| InputGate
    PointerInput --> Canvas
    PointerInput -->|"ReleaseOut / HoverOut"| ZoomComp
```

### 2.2 屏蔽态切换与离画布拖拽清理时序

```mermaid
sequenceDiagram
    participant U as 用户 / 浏览器
    participant C as Egret Canvas
    participant W as window
    participant IG as Helpers_InputGate
    participant PI as Helpers_PointerInput
    participant Z as UiZoomableComponent

    Note over U,Z: 场景 A：拖地图经过 React HUD 边缘并在画布外松手
    U->>C: pointerdown (pointerId=1)
    C->>PI: 记录 press(1) & hover(1)，派发 Press
    U->>C: pointerleave (pointerId=1)
    PI->>Z: 派发 HoverOut，清空 _mouseX/_mouseY，cursor="auto"
    Note over PI: 保留 press(1)，不断拖
    U->>W: pointerup (target!=canvas, pointerId=1)
    W->>PI: 先移除 press(1)/status(1)，派发 ReleaseOut
    PI->>Z: _onTouchReleaseOutside 释放触点

    Note over U,Z: 场景 B：弹窗开启触发 InputGate 屏蔽
    U->>IG: release = pushModalBlocker()
    IG->>IG: KbManager.pushBlocker() + pointerBlockerCount: 0 -> 1
    IG->>PI: 通知 isBlocked = true
    PI->>PI: cancelAllActivePointers()（先清状态再派发 ReleaseOut / HoverOut）
    PI->>C: cursor = "auto"
    U->>C: wheel / pointerdown(含右键) / pointermove
    C->>PI: isPointerBlocked() === true -> 直接忽略
    U->>IG: release()
    IG->>IG: pointerBlockerCount: 1 -> 0，通知 isBlocked = false
```

---

## 3. 逐模块详细设计契约

### 3.1 `src/FloatText.ts`、`src/uiBridges/LegacyFloatText.ts`、`src/uiBridges/LegacyUiBridgeAdapter.ts` 与 `src/internal.ts`

1. **`src/FloatText.ts`（纯门面转发，零 Egret / UI 依赖）**：
   - 仅导入 `UiBridges_AppUiBridge` 与 `type Lang_TextType`；
   - 保留既有对外签名，不修改任何调用方：
     ```ts
     import {
         UiBridges_AppUiBridge,
         type Lang_TextType,
     } from "./internal.ts";

     export function show(text: string): void {
         UiBridges_AppUiBridge.showToast(text);
     }

     export function showLang(langTextType: Lang_TextType.TextType): void {
         UiBridges_AppUiBridge.showToastLang(langTextType);
     }
     ```
   - 保持其在 `src/internal.ts` 中的既有位置（约第 14 行 `export * as FloatText from "./FloatText.ts";`），因其现在仅依赖 `UiBridges_AppUiBridge`（约第 18 行，运行时函数调用无初始化顺序问题）。

2. **`src/uiBridges/LegacyFloatText.ts`（新建，承接原 Egret 飘字渲染）**：
   - 完整迁入原 `src/FloatText.ts` 中的 `UiFloatText`、`StartY`、`DisplayLayerId.FloatText` 叠加衰减与缓动逻辑；
   - 导出 API：
     ```ts
     export function show(text: string): void;
     export function showLang(langTextType: Lang_TextType.TextType): void;
     export function resetForTest(): void; // 清空缓存的 _container 引用，防止跨用例残留旧 Stage
     ```
   - 在 `src/internal.ts` 中的导出位置：**必须**置于 `Ui_Components_UiContainer` 与 `Ui_Components_UiLabel` 之后、`UiBridges_LegacyUiBridgeAdapter`（约第 497 行）之前，例如：
     ```ts
     export * as UiBridges_LegacyFloatText from "./uiBridges/LegacyFloatText.ts";
     ```
   - 模块顶部不得在 import 阶段访问 `Stages_StageManager.getLayer(...)`，维持首次 `show()` 时惰性获取。

3. **`src/uiBridges/LegacyUiBridgeAdapter.ts`**：
   - 将 `FloatText` 替换为 `UiBridges_LegacyFloatText`：
     ```ts
     showToast     : text => UiBridges_LegacyFloatText.show(text),
     showToastLang : textType => UiBridges_LegacyFloatText.showLang(textType),
     ```
   - 彻底消除经由 `FloatText` 回流到 `AppUiBridge` 的递归风险。

4. **边界守卫（`tests/infra-egret-boundary.test.mjs`）**：
   - `isForbiddenUiOrHostIdentifier` 继续禁止 `FloatText` 与 `*_FloatText`（从而自动覆盖 `UiBridges_LegacyFloatText`），确保所有核心/边界模块均走 `UiBridges_AppUiBridge`；
   - 在针对 `src/FloatText.ts` 的单测（或边界断言）中额外验证 `src/FloatText.ts` 本身不含 `Egret_*`、`Stages_*`、`Ui_*`、`Tween_*`。

---

### 3.2 `index.html`、`src/helpers/Compatibility.ts`、`src/appSessions/AppCore.ts` 与 `src/uiBridges/LegacyUiShell.ts`

1. **`index.html`**：
   - 从 `html, body` 样式中移除 `touch-action: none;`；
   - 新增画布容器样式规则：
     ```css
     .egret-player {
       touch-action: none;
     }
     ```
   - **保持不变**：`#TextInputContainer`、`#TransparentTouchLayer`、内联脚本（含 `window.CLIENT_VERSION`、`window.GAME_VERSION`、`window.TEXT_INPUT_CONTAINER`、`window.TRANSPARENT_TOUCH_LAYER`）以及 `<title>TinyWars</title>`。

2. **`src/helpers/Compatibility.ts`**：
   - **移除** `preventContextMenu()` 函数及调用（迁移至 `PointerInput.ts` 的 `_canvas` 上）；
   - 新增类型与接口：
     ```ts
     export interface CompatibilityInitOptions {
         /**
          * 为 true 时启用 history.pushState + popstate 防误退提示（A0194）。
          * 默认为 false（未来 React 路由壳可自由接管浏览器历史）。
          */
         preventBrowserBack? : boolean;
     }

     export function init(options?: CompatibilityInitOptions): void;
     export function enablePreventBrowserBack(): () => void;
     export function disablePreventBrowserBack(): void;
     export function isPreventBrowserBackEnabled(): boolean;
     export function resetForTest(): void;
     ```
   - 行为契约：
     - `init(options)` **幂等**：页面可见性监听（`visibilitychange` / `pagehide` / `pageshow` / `qbrowserVisibilityChange` / `blur` / `focus` / `postX5GamePlayerMessage`）仅首次注册一次并记录卸载回调清单；
     - 若 `options?.preventBrowserBack === true`，调用 `enablePreventBrowserBack()`；若为 `false` 或省略，**不**调用 `history.pushState`、**不**监听 `popstate`；
     - `enablePreventBrowserBack()`：若已启用则直接返回指向当前激活实例的幂等释放函数（**不**重复 `pushState`、**不**重复监听 `popstate`）；启用时执行一次 `window.history.pushState({ url: window.location.href }, "", window.location.href)` 并绑定 `popstate` 监听，释放时精确移除监听器；
     - `disablePreventBrowserBack()`：立即解除当前激活的 `popstate` 监听并将状态复位；
     - `resetForTest()`：解除 `popstate` 与全部可见性监听器，复位 `_isInitialized`、`_isGameHidden` 及相关内部句柄。

3. **`src/appSessions/AppCore.ts`**：
   - 在 `AppCoreBootstrapOptions` 中新增可选字段：
     ```ts
     /**
      * 为 true 时启用浏览器返回拦截提示（preventBrowserBack）。
      * 默认为 false（适用于未来带 URL 路由的 React-First 壳）。
      */
     preventBrowserBack? : boolean;
     ```
   - `bootstrap()` 中将 `Helpers_Compatibility.init();` 改为：
     ```ts
     Helpers_Compatibility.init({
         preventBrowserBack : options.preventBrowserBack === true,
     });
     ```
   - `resetForTest()` 中补充调用 `Helpers_Compatibility.disablePreventBrowserBack();`（避免跨用例泄漏 `popstate` 监听）。

4. **`src/uiBridges/LegacyUiShell.ts`**：
   - 在 `startLegacyApp()` 调用 `AppSessions_AppCore.bootstrap(...)` 时显式传入：
     ```ts
     requireUiReadyForLobby : true,
     preventBrowserBack     : true,
     ```

---

### 3.3 `src/helpers/InputGate.ts`（新建）与 `src/keyboard/KbManager.ts`

1. **`src/helpers/InputGate.ts`**（零 Egret、零 DOM、零 UI 宿主依赖）：
   - 精确导出 API：
     ```ts
     export type PointerBlockedListener = (isBlocked: boolean) => void;

     export function pushPointerBlocker(): () => void;
     export function isPointerBlocked(): boolean;
     export function getPointerBlockerCount(): number;
     export function subscribePointerBlocked(listener: PointerBlockedListener): () => void;
     export function pushModalBlocker(): () => void;
     export function resetForTest(): void;
     ```
   - 行为契约：
     - 使用递增令牌 + `Set<number>` 管理 pointer blocker（与 `Keyboard_KbManager.pushBlocker()` 风格完全一致）；
     - 仅在活跃数 `0 -> 1`（`true`）与 `1 -> 0`（`false`）翻转时通知订阅者；通知时使用 `Array.from(_listeners)` 快照遍历，且检查 `_listeners.has(listener)` 防止回调期间退订后仍被调用；
     - `pushPointerBlocker()`、`subscribePointerBlocked()`、`pushModalBlocker()` 返回的释放/退订函数均必须**幂等**（重复调用无副作用）；
     - `pushModalBlocker()` 同时调用 `Keyboard_KbManager.pushBlocker()` 与 `pushPointerBlocker()`，返回单一幂等函数同时释放两者；
     - `resetForTest()` 清空 `_pointerBlockerTokenSet` 与 `_listeners`（不向外广播，确保测试隔离干净）。
   - `src/internal.ts` 导出顺序：置于 `Keyboard_KbManager`（约第 536 行）之后：
     ```ts
     export * as Helpers_InputGate from "./helpers/InputGate.ts";
     ```
   - `src/keyboard/KbManager.ts`：本次**不破坏**任何既有 API，仅保持对齐；在 `tests/infra-egret-boundary.test.mjs` 中将 `'src/keyboard/'` 加入 `BOUNDARY_PREFIXES`，并将 `'src/helpers/InputGate.ts'` 加入 `BOUNDARY_EXACT`。

---

### 3.4 `src/helpers/PointerInput.ts`

1. **监听器清单与完整可拆卸管理**：
   - 将当前匿名内联监听器收口为具名函数/清理数组 `_cleanupCallbacks: Array<() => void>`：
     - `_canvas`：`touchend`（`{ passive: false }`）、`contextmenu`（`if (e.button >= 0) { e.preventDefault(); }`）、`wheel`（`passive: false` 否维持现有行为）、`pointercancel`、`pointerdown`、`pointerup`、`pointermove`、`pointerleave`；
     - `window`：`pointerup`、`pointercancel`、`blur`；
     - `Notifications_Dispatcher`：`"GameHidden"` -> `cancelAllActivePointers()`；
     - `Helpers_InputGate`：`subscribePointerBlocked(isBlocked => { if (isBlocked) { cancelAllActivePointers(); } })`；
     - `Egret_Egret.startTick(_onCursorTick, undefined)` -> `disable()` 中通过 `Egret_Egret.stopTick(_onCursorTick, undefined)` 匹配移除。
   - **导出控制 API**：
     ```ts
     export function enable(): void;
     export function disable(): void;
     export function cancelAllActivePointers(): void;
     export function resetForTest(): void;
     ```
     - 若需在无 Egret/DOM 环境下完整单元测试，建议引入可选的 `PointerInputRuntimeAdapter` 与 `setRuntimeAdapterForTest(adapter: Partial<PointerInputRuntimeAdapter> | null): void`（与 `ResManager` / `EgretHost` / `FrameScheduler` 风格一致），默认适配器直连 `Stages_StageManager`、`Stages_EgretHost`、`window` 与 `Egret_Egret.startTick/stopTick`。

2. **事件数据与 `rawEvent` 兼容性**：
   - 在编码前**务必**全局检索 `.rawEvent` 的全部消费点，确认是否允许将 `PointerUnifiedEventData.rawEvent` 改为 `PointerEvent | WheelEvent | undefined`（用于 `cancelAllActivePointers()`、`window.blur`、`GameHidden`、`InputGate` 屏蔽触发的合成 `ReleaseOut` / `HoverOut` 事件）。
   - 若发现现有消费方假定 `rawEvent` 非空，须在文档/代码评审中最小化适配该消费点，禁止用伪造 `as unknown as PointerEvent` 硬塞。

3. **核心交互契约**：
   - **blocked 短路**：
     - `_canvas` 的 `touchend`、`wheel`、`pointerdown`（含 `e.button === 2` 的 `MouseRightButtonClicked`）、`pointermove`、`pointerup`、`pointercancel` 入口均检查 `if (Helpers_InputGate.isPointerBlocked()) { return; }`；
     - `_onCursorTick` / `updateMouseStyle()` 检查 `if (Helpers_InputGate.isPointerBlocked()) { return; }`；
     - `_canvas` 的 `contextmenu` 保持拦截（仅作用于画布自身，DOM 浮层/React 弹窗不会命中 `_canvas`）。
   - **`pointerleave`（温和语义）**：
     - 获取 `e.pointerId` 对应的 `lastHover`；
     - 先从 `PointerHoverObjectDict` 删除 `e.pointerId`，再向 `lastHover` 派发 `HoverOut`；
     - 清空 `_mouseX = undefined`、`_mouseY = undefined`，将 `_canvas.style.cursor = getStyleString(MouseStyleType.Auto)`；
     - **不**清理 `PointerPressObjectDict` 与 `PointerPressStatusDict`。
   - **`window` 的 `pointerup` / `pointercancel`（兜底释放画布外松手）**：
     - 若 `e.button === 2` 或 `e.target === _canvas`，直接 return（避免与 `_canvas` 监听器重复处理）；
     - 若 `PointerPressObjectDict` 中不存在 `e.pointerId`，直接 return；
     - 先取出 `lastPressObject` 并删除 `PointerPressObjectDict` / `PointerPressStatusDict` 中对应项（防回调重入）；
     - 计算坐标（`getStagePoint(e)`，若环境坐标异常则回退到 `{ x: _mouseX ?? 0, y: _mouseY ?? 0 }`），派发 `ReleaseOut`。
   - **`cancelAllActivePointers()`（原子性清理）**：
     - 快照收集 `PointerPressObjectDict` 与 `PointerHoverObjectDict` 中的全部条目；
     - **先**清空 `PointerPressObjectDict`、`PointerPressStatusDict`、`PointerHoverObjectDict` 与 `_mouseX` / `_mouseY`，并将 `_canvas.style.cursor` 复位为 `"auto"`；
     - **再**逐一派发 `ReleaseOut`（针对存活的 press 对象）与 `HoverOut`（针对存活的 hover 对象），确保回调重入期间状态已干净。
   - **若 `enable()` 时已处于 `isPointerBlocked()`**：保持当前安全初态（cursor `"auto"`，等待 blocker 释放后恢复响应）。
   - **`disable()`**：幂等，执行全部 cleanup 回调（含 `stopTick`、`InputGate` 退订、`Notify` 移除、`window`/`_canvas` 监听移除），并调用 `cancelAllActivePointers()`；置 `_isEnabled = false`。
   - **`resetForTest()`**：调用 `disable()`，清空 `MouseExpectedStyleArray`、`PointerMoveTimeDict`，复位 `_frames = 0` 与测试适配器。

---

### 3.5 `vite.config.ts`（新建，极简基线）

- 在仓库根目录新建 `vite.config.ts`：
  ```ts
  import { defineConfig } from "vite";

  export default defineConfig({
      build : {
          outDir : "dist",
      },
  });
  ```
- **约束**：
  - 遵循 `eslint.config.ts`（4 空格缩进、分号、冒号对齐、尾逗号）；
  - 暂不添加 `@vitejs/plugin-react`、`@tailwindcss/vite`、`resolve.alias` 或 `build.rollupOptions.output.manualChunks`；
  - `npm run build` 后必须验证 `dist/index.html` 仍包含 `utils/publisher/index.js` 正则替换所需的 3 处文本：
    - `window.CLIENT_VERSION`
    - `window.GAME_VERSION`
    - `<title>TinyWars</title>`

---

## 4. 里程碑拆解（M1–M4）与验收标准

| 里程碑 | 目标 | 涉及文件 | 测试要求 | 验收标准 |
| --- | --- | --- | --- | --- |
| **M1** | `FloatText` 门面转发 + `LegacyFloatText` 拆分 + `LegacyUiBridgeAdapter` 切换 | `src/FloatText.ts`<br>`src/uiBridges/LegacyFloatText.ts`（新建）<br>`src/uiBridges/LegacyUiBridgeAdapter.ts`<br>`src/internal.ts` | 新增或扩展 `tests/ui-bridges.test.mjs`：验证 `FloatText.show/showLang` 经 `AppUiBridge` 转发、`patchHandler` 可完整拦截、接入 `LegacyUiBridgeAdapter` 后零递归死循环、`LegacyFloatText.resetForTest()` 有效 | 1. 170 个旧 UI 文件零改动；<br>2. `src/FloatText.ts` 零 `Egret_*` / `Stages_*` / `Ui_*` / `Tween_*` 引用；<br>3. `npm run check` 与 `tests/ui-bridges.test.mjs` 通过。 |
| **M2** | `index.html` `touch-action` 下沉 + `Compatibility.ts` 边界收窄与可卸载开关 + `AppCore` / `LegacyUiShell` 接线 | `index.html`<br>`src/helpers/Compatibility.ts`<br>`src/appSessions/AppCore.ts`<br>`src/uiBridges/LegacyUiShell.ts` | 新增 `tests/compatibility.test.mjs`；更新 `tests/app-core-bootstrap.test.mjs` | 1. `index.html` 中 `touch-action: none` 仅存在于 `.egret-player`；<br>2. `Compatibility.ts` 不再绑定 `document` 级 `contextmenu`；<br>3. `AppCore.bootstrap()` 默认不调用 `history.pushState` / 不注册 `popstate`，`LegacyUiShell` 显式传 `preventBrowserBack: true`；<br>4. `enablePreventBrowserBack()` 幂等且可卸载。 |
| **M3** | 新建零 Egret 的 `InputGate.ts` + `PointerInput.ts` 隔离、离画布清理与可拆卸改造 + 边界守卫升级 | `src/helpers/InputGate.ts`（新建）<br>`src/helpers/PointerInput.ts`<br>`src/internal.ts`<br>`tests/infra-egret-boundary.test.mjs` | 新增 `tests/input-gate.test.mjs` 与 `tests/pointer-input.test.mjs`；更新 `tests/infra-egret-boundary.test.mjs` | 1. `InputGate` 独立于 `Egret_*` / DOM，且与 `KbManager` 一并受 AST 边界守卫锁定；<br>2. `pointerleave` 仅清 hover & cursor、保留 press；`window` `pointerup`/`pointercancel` 兜底释放画布外松手且不与 `_canvas` 重复派发；<br>3. `blocked` / `blur` / `GameHidden` 均执行 `cancelAllActivePointers()`；<br>4. `blocked` 期间屏蔽右键 `MouseRightButtonClicked` 与滚轮/指针事件；<br>5. `_canvas` 拦截 `contextmenu`；`disable()` 精确解除 `startTick` 与全部监听。 |
| **M4** | 补建基线 `vite.config.ts` + 发布兼容性核验 + 全量回归 | `vite.config.ts`（新建） | 全量 `npm test` + `npm run check` + 目标文件 ESLint + `npm run build` | 1. `dist/index.html` 保留 `window.CLIENT_VERSION`、`window.GAME_VERSION`、`<title>TinyWars</title>`；<br>2. 全量类型检查、单测、构建通过，目标新/改文件 ESLint 零 error；<br>3. 浏览器实机冒烟：登录 -> 大厅 -> 战场拖拽/缩放/右键取消/弹窗 Toast 正常、无控制台报错。 |

### 统一校验命令（Windows PowerShell）

```powershell
# 类型检查
npm run check

# 聚焦单测（按当前里程碑选择）
node --experimental-vm-modules --test tests/ui-bridges.test.mjs
node --experimental-vm-modules --test tests/compatibility.test.mjs
node --experimental-vm-modules --test tests/app-core-bootstrap.test.mjs
node --experimental-vm-modules --test tests/input-gate.test.mjs
node --experimental-vm-modules --test tests/pointer-input.test.mjs
node --experimental-vm-modules --test tests/infra-egret-boundary.test.mjs

# 改动文件 ESLint 检查
npx eslint vite.config.ts src/FloatText.ts src/helpers/InputGate.ts src/helpers/Compatibility.ts src/helpers/PointerInput.ts src/uiBridges/LegacyFloatText.ts src/uiBridges/LegacyUiBridgeAdapter.ts src/uiBridges/LegacyUiShell.ts src/appSessions/AppCore.ts

# M4 全量回归与构建产物核验
npm test
npm run build
Select-String -Path dist\index.html -Pattern "window\.CLIENT_VERSION|window\.GAME_VERSION|<title>TinyWars</title>"
```

---

## 5. 风险、踩坑点与长期演进约定

1. **`FloatText` 递归死循环与 `internal.ts` 导出顺序**：
   - `LegacyUiBridgeAdapter` 必须改为调用 `UiBridges_LegacyFloatText` 而非 `FloatText`，否则任何 `FloatText.show()` 会立即栈溢出。
   - `UiBridges_LegacyFloatText` 在 `src/internal.ts` 中必须置于 `Ui_Components_UiContainer` / `Ui_Components_UiLabel` 之后、`UiBridges_LegacyUiBridgeAdapter` 之前。
2. **`PointerUnifiedEventData.rawEvent` 合成事件兼容性**：
   - `cancelAllActivePointers()`、`window.blur`、`GameHidden`、`InputGate` 屏蔽触发 `ReleaseOut` / `HoverOut` 时没有真实 `PointerEvent`。编码前必须检索全库 `.rawEvent` 消费点，平滑兼容 `undefined` 类型而非强转伪造对象。
3. **`window` `pointerup` 与 `_canvas` `pointerup` 冒泡防重复**：
   - 在画布内松手时事件会先触发 `_canvas` 的 `pointerup` 再冒泡到 `window`。通过 `if (e.target === _canvas) { return; }` 跳过，同时坚持“先从 `PointerPressObjectDict` 删除再派发事件”，双保险防重复与重入。
4. **`Egret_Egret.startTick` / `stopTick` 配对清理与右键拦截语义**：
   - `PointerInput.disable()` 必须使用与 `startTick` 相同的具名回调引用调用 `stopTick`。
   - Legacy 模式下 `CommonConfirmPanel` 仍通过监听 `"MouseRightButtonClicked"`（priority `10`）阻断底层 `MpwSidePanel` / `SpwSidePanel` 取消动作；未来 React Modal 直接调用 `Helpers_InputGate.pushModalBlocker()` 即可在源头阻断画布右键与键盘，无需注册旧通知事件。
5. **暂不清理 `TRANSPARENT_TOUCH_LAYER` 与 `TEXT_INPUT_CONTAINER`**：
   - 这两个全局层服务于 Legacy 移动端 Canvas 文本输入（`UiTextInput.ts`）与剪贴板手势激活（`BwMarkGridPanel.ts`、`MeImportExportPanel.ts`、`UserLoginBackgroundPanel.ts`），应随对应旧面板迁至 React 时自然退役，避免提前改动引入回归。
6. **`vite.config.ts` 与发布脚本**：
   - `utils/publisher/index.js`（由 `buildAndCopy.bat` 调用）会执行 `npm run build` 并对 `dist/index.html` 的 `window.CLIENT_VERSION`、`window.GAME_VERSION`、`<title>TinyWars</title>` 做正则替换。后续引入 React / Tailwind 或配置 Vite 插件时须继续保持 `dist/index.html` 中这三处标记可匹配。
7. **与后续前置阶段的衔接**：
   - 本文档落地后，可无缝继续推进：
     - **协议与状态层升级**：前后端协同新增 `MessageContainer.request_id` + `Networks_Manager.request()`；升级 `CachedDataAccessor`（修失败挂死 + `getSnapshot` / `subscribe` / `invalidate`）；建立核心不可变快照 Store；
     - **棋盘与地图预览宿主化**：`WarView` 脱离 `BwWarPanel`、定义 `BoardCameraBridge`（坐标投影 + 动态安全区）与地图预览双轨方案（静态缩略图 + `MapPreviewSurface`）。
