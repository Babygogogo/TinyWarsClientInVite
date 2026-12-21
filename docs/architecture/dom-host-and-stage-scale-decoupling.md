# TinyWars DOM 叠层宿主、指针捕获与 StageScale 解耦技术规格书

> **文档用途**：本文档为 TinyWars **引入 React + Tailwind 之前（阶段 A 第 3 点）**「`index.html` 固定 5 层 DOM 叠层骨架、`UiBridges_CanvasSurfaceBridge` 纯状态桥、`Stages_DomHost` 宿主收口与首屏加载层复用、`StageManager.ScreenAdapter` 双适配模式（`"legacyScaled"` / `"viewport"`）与 `stageScale` Legacy-only 解耦、`Helpers_PointerInput` 按 `pointerId` 的 `setPointerCapture` 捕获与配对释放」的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖）。后续任意开发会话只需结合仓库根目录 [AGENTS.md](../../AGENTS.md) 与本文档，即可按里程碑 **M1–M4** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 生成管线或旧 `.exml` 皮肤）。
>
> **范围边界**：
> - **纳入范围（M1–M4）**：
>   1. **M1 — `index.html` 固定 5 层 DOM 骨架与 `UiBridges_CanvasSurfaceBridge` 纯状态桥**：在 `index.html` 中固化 `.egret-player` / `#TextInputContainer` / `#TransparentTouchLayer` / `#tw-ui-root` / `#tw-modal-root` / `#outLoadingLayer` 的静态层级与 `pointer-events` 契约；新增 `src/uiBridges/CanvasSurfaceBridge.ts`（复用 `AuxiliaryTypes_ExternalStore`，纳入 `src/internal.ts` 与 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_EXACT`），以不可变冻结快照汇总 `isCanvasActive`、`isBoardActive`、`isMapPreviewActive`、`activeLegacyForegroundPanelIds` 与 `shouldYieldOpaquePage`。
>   2. **M2 — `Stages_DomHost` 宿主管理收口 + `BoardHost` / `GamePanels_Manager` / `LegacyUiShell` 接入**：新增 `src/stages/DomHost.ts`，统一导出 DOM ID 与 z-index 常量表，订阅 `Stages_EgretHost` 与 `UiBridges_MapPreviewBridge` 并同步驱动 `CanvasSurfaceBridge` 与 `.egret-player` 空闲休眠样式（`visibility: hidden; pointer-events: none;`，禁用 `display: none`），收口 `#outLoadingLayer` / `#loadingTxt` 的移除与重试 UI；在 `Stages_BoardHost` 同步 `isBoardActive`；在 `GamePanels_Manager` 上报排除 `Bottom` 层与豁免名单后的前景 Legacy 面板 ID 列表；重构 `UiBridges_LegacyUiShell` 复用 `Stages_DomHost` 并在测试卸载时清空上报。
>   3. **M3 — `StageManager.ScreenAdapter` 双适配模式与 `stageScale` Legacy-only 解耦**：在 `src/stages/StageManager.ts` 新增 `ScreenAdapterMode = "legacyScaled" | "viewport"`（默认 `"legacyScaled"` 保证 Legacy 零回归；`"viewport"` 1:1 对齐 CSS 视口宽高并完全忽略 `stageScale`）；在 `src/stages/EgretHost.ts` 透传 `boot(options?: { screenAdapterMode?: ScreenAdapterMode })` 与 `setScreenAdapterMode(mode)`；将 `stageScale` 链路明确标记为 Legacy-only 废弃项（待 `internalLegacy.ts` 退役时整块删除）。
>   4. **M4 — `Helpers_PointerInput` 按 `pointerId` 的 `setPointerCapture` 捕获与配对释放**：在 `src/helpers/PointerInput.ts` 的 `onCanvasPointerDown` 按 `pointerId` 启用 `canvas.setPointerCapture`（带能力探测与 `try/catch` 降级），维护 `_capturedPointerIdSet`，并在 `pointerup` / `pointercancel` / `onWindowPointerEnd` / `cancelAllActivePointers` / `disable` 中配对释放 `releasePointerCapture`，确保战局拖图、双指缩放与路径拖拽滑过 React HUD 卡片或离开视口时不中断。
> - **明确不纳入范围**：
>   - 不引入 React / Tailwind 及其 Vite 插件，不修改 `package.json`、`vite.config.ts`、`tsconfig.json`；
>   - 不拆分 `src/assets/resource/default.res.json`（已核实 `main` 资源组仅包含 `bg_002` 一张图，其余 118 项资源已按需懒加载）；
>   - 不删除现有 `UserSetStageScalePanel`、`LocalSettingsStore.display.stageScale` 或 `LocalSettingsController.*StageScale`（仅做 Legacy-only 废弃标注，随 `internalLegacy.ts` 退役时清理），也不新增 `uiScale`；
>   - 不实现单 Canvas 内的局部 DOM 矩形裁剪（`MapPreviewHost` viewport crop），也不拆分双 Egret / 双 WebGL Context；
>   - 不改动 `AppScene` 路由可序列化化（阶段 A 第 4 点）、领域 Model 快照化（阶段 A 第 2 点）、War HUD Store（阶段 A 第 1 点）或后端协议；
>   - 不改动 `src/Main.ts` 对 `./internalLegacy.ts` 动态导入的现有护栏规则，不扩展 `Helpers_InputGate` 做细粒度区域/通道拦截。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

以下 8 条不变量已在方案对齐（`/grill-me`）阶段确认，实现期间必须严格遵守：

1. **零 React / 零边界越权**：
   - `src/uiBridges/CanvasSurfaceBridge.ts` 位于 `src/internal.ts` 并加入 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_EXACT`，**零 DOM / 零 React / 零 `Egret_*` / 零 `Stages_*` / 零 `GamePanels_*` / 零 `Ui_*` 依赖**，只依赖 `AuxiliaryTypes_ExternalStore`。
   - `src/stages/DomHost.ts` 位于 `src/internal.ts`，可依赖 `Stages_EgretHost`、`UiBridges_CanvasSurfaceBridge`、`UiBridges_MapPreviewBridge`，但**绝不依赖 `internalLegacy.ts`、`GamePanels_*` 或 React**。
2. **固定 5 层静态 DOM 叠层（不动态切换 Canvas `z-index`）**：
   - `.egret-player` 永久固定在最底层（`z-index: 0`），避免移动端/Safari 动态重排 WebGL 合成层导致闪屏，也避免战局内抬高 Canvas 连带遮没 React 菜单。
   - React 主挂载根 `#tw-ui-root`（`z-index: 20`）与模态层 `#tw-modal-root`（`z-index: 30`）永远高于 Legacy 伴生浮层 `#TextInputContainer`（`z-index: 10`）与 `#TransparentTouchLayer`（`z-index: 15`），首屏 `#outLoadingLayer`（`z-index: 10000`）启动完成后移除。
3. **Canvas 空闲休眠仅用 `visibility: hidden`（禁止 `display: none`）**：
   - 当 `isCanvasActive === false`（即 `Stages_EgretHost` 的 `activeRenderLeaseCount === 0`）时，对 `.egret-player` 仅施加 `visibility: hidden; pointer-events: none;`。
   - **禁止使用 `display: none`**：确保 `canvas.getBoundingClientRect()` 始终返回有效矩形、WebGL 上下文保持热态且重新激活时无上下文重建抖动。
4. **`shouldYieldOpaquePage` 精确口径（战局棋盘不触发自我隐藏）**：
   - `shouldYieldOpaquePage` 严格定义为 `isMapPreviewActive || activeLegacyForegroundPanelIds.length > 0`。
   - `isBoardActive`（`BoardHost` 已挂载棋盘）**绝不单独触发 `shouldYieldOpaquePage`**，避免玩家在战局中打开不透明 React 菜单/详情页时被底层棋盘误隐藏。
   - `GamePanels_Manager` 上报前景 Legacy 面板时，只统计 `entry.kind === "legacy"`、`config.layer !== Graphics_Constants.DisplayLayerId.Bottom` 且不在豁免名单内的 `panelId`；不透明 React 页面通过 `visibility: hidden; pointer-events: none;` 让位（保留挂载态与筛选/滚动位置）。
   - 共存期迁移顺序约定：优先迁移 `AppUiBridge` 公共弹窗，尽快消除未接管半透明 Legacy 弹窗的视觉割裂。
5. **原生 CSS `pointer-events` 分流 + `InputGate` 语义不变**：
   - `#tw-ui-root` 与 `#tw-modal-root` 默认 `pointer-events: none;`，仅交互控件/模态面板自身设 `pointer-events: auto;`。
   - `Helpers_InputGate` 保持现有的全局 `pushPointerBlocker` / `pushModalBlocker` 语义，不引入区域矩形白/黑名单或细粒度通道拦截；React 模态打开时调用 `pushModalBlocker()` 并配对释放。
6. **`Helpers_PointerInput` `setPointerCapture` 捕获/释放严格对称**：
   - 在 `onCanvasPointerDown`（非右键且未被 `InputGate` 阻断）按 `pointerId` 调用 `setPointerCapture`，支持移动端多指独立捕获；所有结束路径（`pointerup`、`pointercancel`、`onWindowPointerEnd`、`cancelAllActivePointers`、`disable`）都必须配对调用 `releasePointerCapture`。
   - 所有捕获/释放调用均需做能力探测与 `try/catch` 降级，兼容无 DOM / 合成事件的 Node VM 单测及浏览器特殊边界。
7. **`ScreenAdapter` 双模式与 `stageScale` Legacy-only 语义**：
   - `StageManager` 支持 `"legacyScaled"`（默认，保留 `960×540 × stageScale / 100` 以保障 Legacy 零回归）与 `"viewport"`（1:1 CSS 像素，完全忽略 `stageScale`，供未来 React-First 壳使用）。
   - `setStageScale(scale)` 仅在 `screenAdapterMode === "legacyScaled"` 时触发 `Egret_Egret.updateAllScreens()`；在 `"viewport"` 模式下禁止触发无关重算。
   - 不引入 `uiScale`；`stageScale` 链路标记为 Legacy-only 废弃项，待 `internalLegacy.ts` 退役时整块删除。
8. **快照引用稳定性、单向依赖与测试完全可复位**：
   - `CanvasSurfaceBridge.getSnapshot()` 返回冻结不可变快照；未发生语义变化时重复写入或重复读取必须返回同一引用（`Object.is`），`activeLegacyForegroundPanelIds` 去重并按字典序排序后冻结，未变化时复用旧数组引用。
   - 新增模块均提供 `resetForTest()`，确保 Node VM 测试用例间零状态残留。

---

## 2. 总体架构与依赖流图

### 2.1 5 层静态 DOM 叠层规范

| 层级 | 选择器 / ID | `z-index` Token | 默认 `pointer-events` | 职责 | 生命周期 |
|---|---|---|---|---|---|
| 0 | `.egret-player` | `--tw-z-canvas: 0` | 动态（活跃 `auto` / 休眠 `none`） | Egret Canvas（棋盘、`MapPreviewHost`、共存期未接管 Legacy 面板） | 常驻；0 lease 时 `visibility: hidden` |
| 1 | `#TextInputContainer` | `--tw-z-legacy-input: 10` | `none`（仅 Legacy 输入聚焦时 `auto`） | Legacy `UiTextInput` 伴生浮层与移动端输入卡片 | Legacy-only，随 `internalLegacy` 退役 |
| 2 | `#TransparentTouchLayer` | `--tw-z-legacy-touch: 15` | `none` | Legacy 防误触穿透层 | Legacy-only，随 `internalLegacy` 退役 |
| 3 | `#tw-ui-root` | `--tw-z-ui-root: 20` | `none`（交互元素 `auto`） | 未来 React 主挂载根（Page / HUD / 全屏 `MapPreview` 透明控制栏） | React-First 引入后启用 |
| 4 | `#tw-modal-root` | `--tw-z-modal-root: 30` | `none`（Modal/Toast 自身 `auto`） | 未来 React Modal / Dialog / Toast Portal（打开 Modal 时配对 `pushModalBlocker()`） | React-First 引入后启用 |
| 5 | `#outLoadingLayer` | `--tw-z-loading: 10000` | `auto` | 首屏静态加载遮罩与启动失败重试提示 | 启动完成调用 `DomHost.dismissLoadingOverlay()` 后移除 |

### 2.2 DOM 宿主与 `CanvasSurfaceBridge` 数据流（M1–M2）

```mermaid
flowchart LR
    ExternalStore["AuxiliaryTypes_ExternalStore"]
    SurfaceBridge["UiBridges_CanvasSurfaceBridge"]
    DomHost["Stages_DomHost"]

    EgretHost["Stages_EgretHost"]
    BoardHost["Stages_BoardHost"]
    MapPreviewBridge["UiBridges_MapPreviewBridge"]
    PanelManager["GamePanels_Manager (Legacy)"]
    LegacyShell["UiBridges_LegacyUiShell"]
    FutureReact["Future React Shell (#tw-ui-root / #tw-modal-root)"]
    EgretCanvas[".egret-player (z=0)"]
    LoadingDom["#outLoadingLayer (z=10000)"]

    ExternalStore --> SurfaceBridge
    EgretHost -->|"activeRenderLeaseCount > 0"| DomHost
    MapPreviewBridge -->|"isOpen"| DomHost
    DomHost -->|"setCanvasActive / setMapPreviewActive"| SurfaceBridge
    DomHost -->|"visibility & pointer-events"| EgretCanvas
    DomHost -->|"dismiss / retry"| LoadingDom

    BoardHost -->|"setBoardActive"| SurfaceBridge
    PanelManager -->|"setActiveLegacyForegroundPanelIds"| SurfaceBridge
    LegacyShell -->|"install & exempt panelIds"| DomHost
    LegacyShell -->|"configure exemptions"| PanelManager
    FutureReact -->|"useSyncExternalStore"| SurfaceBridge
```

### 2.3 `ScreenAdapter` 双模式与 `PointerInput` 捕获流（M3–M4）

```mermaid
flowchart TD
    Boot["EgretHost.boot({ screenAdapterMode })"] --> SetMode["StageManager.setScreenAdapterMode(mode)"]
    SetMode -->|"legacyScaled (default)"| LegacyCalc["960x540 * (stageScale / 100)"]
    SetMode -->|"viewport (React-First)"| ViewportCalc["1:1 CSS viewport (reviseStageDisplaySize)"]
    StageScale["StageManager.setStageScale(scale)"] --> CheckMode{"mode === 'legacyScaled'?"}
    CheckMode -->|"Yes"| UpdateScreens["Egret.updateAllScreens()"]
    CheckMode -->|"No"| IgnoreUpdate["Skip screen recalc"]

    PointerDown["canvas pointerdown (button !== 2, !InputGate.isPointerBlocked)"] --> Capture["try canvas.setPointerCapture(pointerId)"]
    Capture --> Track["_capturedPointerIdSet.add(pointerId)"]
    Track --> EndPaths["pointerup / pointercancel / window end / cancelAll / disable"]
    EndPaths --> Release["if hasPointerCapture: try releasePointerCapture(pointerId)"]
```

---

## 3. 详细模块设计（M1–M4）

### 3.1 M1：`index.html` 固定 5 层 DOM 骨架与 `src/uiBridges/CanvasSurfaceBridge.ts`

#### 3.1.1 `index.html` 骨架调整
1. 在 `<style>` `:root` 中定义 z-index CSS 变量，作为 DOM 层级的单一真相源：
   ```css
   :root {
     --tw-z-canvas: 0;
     --tw-z-legacy-input: 10;
     --tw-z-legacy-touch: 15;
     --tw-z-ui-root: 20;
     --tw-z-modal-root: 30;
     --tw-z-loading: 10000;
   }
   ```
2. 样式契约：
   - `.egret-player`：增加 `position: fixed; inset: 0; z-index: var(--tw-z-canvas);`（保留既有 `touch-action: none;`）。
   - `#TextInputContainer`：补充 `z-index: var(--tw-z-legacy-input);`（保留既有 `pointer-events: none;` 与 `.tw-mobile-input-active` 逻辑）。
   - `#TransparentTouchLayer`：补充 `z-index: var(--tw-z-legacy-touch);`（保留既有 `pointer-events: none;`）。
   - 新增 `#tw-ui-root` 与 `#tw-modal-root` 基础样式：
     ```css
     #tw-ui-root,
     #tw-modal-root {
       position: fixed;
       inset: 0;
       pointer-events: none;
       overflow: hidden;
     }

     #tw-ui-root {
       z-index: var(--tw-z-ui-root);
     }

     #tw-modal-root {
       z-index: var(--tw-z-modal-root);
     }
     ```
   - `#outLoadingLayer`：将字面量 `z-index: 10000` 改为 `z-index: var(--tw-z-loading)`，并保持 `position: fixed; inset: 0;`。
3. DOM 节点顺序严格按层级排列：
   ```html
   <div style="margin: auto;width: 100%;height: 100%;" class="egret-player" ...></div>
   <div id="TextInputContainer"></div>
   <div id="TransparentTouchLayer"></div>
   <div id="tw-ui-root"></div>
   <div id="tw-modal-root"></div>
   <div id="outLoadingLayer">...</div>
   ```
4. **向后兼容性**：保留 `window.TEXT_INPUT_CONTAINER`、`window.TRANSPARENT_TOUCH_LAYER` 与现有 `#TransparentTouchLayer` 内联脚本不变；两个空挂载根 `#tw-ui-root` / `#tw-modal-root` 默认 `pointer-events: none`，对纯 Legacy 运行期零影响。

#### 3.1.2 `src/uiBridges/CanvasSurfaceBridge.ts`
- **依赖**：仅 `import { AuxiliaryTypes_ExternalStore } from "../internal.ts";`（零 DOM、零 Egret、零 Stages、零 GamePanels）。
- **核心类型与 API**：
  ```ts
  import {
      AuxiliaryTypes_ExternalStore,
  } from "../internal.ts";

  export type CanvasSurfaceSnapshot = Readonly<{
      isCanvasActive                   : boolean;
      isBoardActive                    : boolean;
      isMapPreviewActive               : boolean;
      activeLegacyForegroundPanelIds   : readonly string[];
      shouldYieldOpaquePage            : boolean;
      revision                         : number;
  }>;

  export type CanvasSurfaceListener =
      AuxiliaryTypes_ExternalStore.StoreListener<CanvasSurfaceSnapshot>;

  export function getSnapshot(): CanvasSurfaceSnapshot;
  export function subscribe(listener: CanvasSurfaceListener): () => void;

  export function setCanvasActive(isActive: boolean): CanvasSurfaceSnapshot;
  export function setBoardActive(isActive: boolean): CanvasSurfaceSnapshot;
  export function setMapPreviewActive(isActive: boolean): CanvasSurfaceSnapshot;
  export function setActiveLegacyForegroundPanelIds(
      panelIds: readonly string[],
  ): CanvasSurfaceSnapshot;

  export function resetForTest(): void;
  ```
- **状态规范化与结构共享细节**：
  - 初始快照：
    ```ts
    const _EMPTY_PANEL_IDS: readonly string[] = Object.freeze([]);
    const _INITIAL_SNAPSHOT: CanvasSurfaceSnapshot = Object.freeze({
        isCanvasActive                 : false,
        isBoardActive                  : false,
        isMapPreviewActive             : false,
        activeLegacyForegroundPanelIds : _EMPTY_PANEL_IDS,
        shouldYieldOpaquePage          : false,
        revision                       : 0,
    });
    ```
  - `_normalizePanelIds(panelIds: readonly string[])`：过滤空字符串、去重并按标准字典序排序（`a < b ? -1 : a > b ? 1 : 0`）；若长度为 0 直接复用 `_EMPTY_PANEL_IDS`。
  - `_areStringArraysEqual(a, b)`：长度与逐项 `Object.is` 比较。若新列表与 `prev.activeLegacyForegroundPanelIds` 内容相同，必须复用 `prev.activeLegacyForegroundPanelIds` 引用，避免无意义 `revision` 递增。
  - `shouldYieldOpaquePage` 永远由派生公式计算，不允许外部单独写入：
    ```ts
    function _computeShouldYieldOpaquePage(
        isMapPreviewActive             : boolean,
        activeLegacyForegroundPanelIds : readonly string[],
    ): boolean {
        return isMapPreviewActive || activeLegacyForegroundPanelIds.length > 0;
    }
    ```
  - `setCanvasActive` / `setBoardActive` / `setMapPreviewActive` 均以 `Boolean(isActive)` 归一化；若所有字段与 `prev` 一致则直接返回 `prev`（零通知）。
  - `resetForTest()` 调用 `_store.reset(true)`（重置为初始快照并清空订阅者）。

---

### 3.2 M2：`src/stages/DomHost.ts` 与宿主/面板联动接入

#### 3.2.1 `src/stages/DomHost.ts`
- **职责**：集中管理固定 5 层 DOM 节点的查询、`.egret-player` 空闲休眠样式切换、首屏 `#outLoadingLayer` 移除与重试提示，以及将 `Stages_EgretHost` / `UiBridges_MapPreviewBridge` 状态同步到 `UiBridges_CanvasSurfaceBridge`。
- **常量与类型**：
  ```ts
  export const DOM_IDS = Object.freeze({
      egretPlayerClass      : "egret-player",
      textInputContainer    : "TextInputContainer",
      transparentTouchLayer : "TransparentTouchLayer",
      uiRoot                : "tw-ui-root",
      modalRoot             : "tw-modal-root",
      loadingLayer          : "outLoadingLayer",
      loadingText           : "loadingTxt",
  } as const);

  export const DOM_Z_INDEX = Object.freeze({
      canvas                : 0,
      legacyInput           : 10,
      legacyTouch           : 15,
      uiRoot                : 20,
      modalRoot             : 30,
      loading               : 10000,
  } as const);

  export interface DomHostElementLike {
      style : {
          visibility    : string;
          pointerEvents : string;
      };
  }

  export interface DomHostRuntimeAdapter {
      getEgretContainer        : () => DomHostElementLike | null;
      getUiRoot                : () => HTMLElement | null;
      getModalRoot             : () => HTMLElement | null;
      getLoadingLayer          : () => HTMLElement | null;
      getLoadingText           : () => HTMLElement | null;
      createButton             : (label: string) => HTMLButtonElement | null;
      reloadPage               : () => void;
      getEgretHostSnapshot     : () => Stages_EgretHost.EgretHostSnapshot;
      subscribeEgretHost       : (listener: Stages_EgretHost.EgretHostListener) => () => void;
      getMapPreviewSnapshot    : () => UiBridges_MapPreviewBridge.MapPreviewSnapshot;
      subscribeMapPreview      : (listener: UiBridges_MapPreviewBridge.MapPreviewListener) => () => void;
  }
  ```
- **导出 API**：
  ```ts
  export function install(): () => void;
  export function getEgretContainer(): DomHostElementLike | null;
  export function getUiRoot(): HTMLElement | null;
  export function getModalRoot(): HTMLElement | null;
  export function applyCanvasVisibility(isActive: boolean): void;
  export function dismissLoadingOverlay(): void;
  export function waitForLoadingRetry(
      message      : string,
      retryLabel?  : string,
      retryingText?: string,
  ): Promise<boolean>;
  export function showLoadingReloadRetry(
      message     : string,
      retryLabel? : string,
  ): void;
  export function setRuntimeAdapterForTest(
      adapter: Partial<DomHostRuntimeAdapter> | null,
  ): void;
  export function resetForTest(): void;
  ```
- **关键行为规范**：
  1. **幂等 `install()`**：
     - 重复调用返回同一个卸载函数。
     - 安装时立即执行一次状态同步：
       - `syncCanvasActive(adapter.getEgretHostSnapshot())`：计算 `isActive = snapshot.activeRenderLeaseCount > 0`，调用 `UiBridges_CanvasSurfaceBridge.setCanvasActive(isActive)` 与 `applyCanvasVisibility(isActive)`。
       - `syncMapPreviewActive(adapter.getMapPreviewSnapshot())`：调用 `UiBridges_CanvasSurfaceBridge.setMapPreviewActive(snapshot.isOpen)`。
     - 订阅 `EgretHost` 与 `MapPreviewBridge` 后续变化；卸载时取消订阅，但不强制清空其他宿主（如 `BoardHost`）写入的状态；`resetForTest()` 才卸载并还原 `_runtimeAdapter`、清空 Canvas 显隐缓存标志。
  2. **Canvas 休眠切换 `applyCanvasVisibility(isActive)`**：
     - 获取 `container = _runtimeAdapter.getEgretContainer()`；若为 `null` 则安全忽略（便于 Node VM 与未来渐进场景）。
     - `isActive === true`：`container.style.visibility = "visible"; container.style.pointerEvents = "auto";`。
     - `isActive === false`：`container.style.visibility = "hidden"; container.style.pointerEvents = "none";`。
     - **严禁触碰 `container.style.display`**。
  3. **首屏加载遮罩收口**：
     - `dismissLoadingOverlay()`：移除 `#outLoadingLayer`（不存在时安全 no-op）。
     - `waitForLoadingRetry(message, retryLabel = "Retry", retryingText = "Retrying...")`：若 `#loadingTxt` 不存在则立即返回 `false`（由调用方决定是否 `throw`）；否则用 `replaceChildren(message, " ", retryButton)` 渲染按钮，点击后禁用按钮并替换为 `retryingText`，返回 `true`。
     - `showLoadingReloadRetry(message, retryLabel = "Retry")`：若 `#loadingTxt` 不存在则返回 `false`；否则渲染点击触发 `_runtimeAdapter.reloadPage()` 的按钮并返回 `true`（`void` 版本或返回 `boolean` 供调用方决定是否抛错）。
     - *注：函数签名统一返回 `boolean` 更利于 `LegacyUiShell` 在无 DOM 环境直接重抛原异常。*

#### 3.2.2 `src/stages/BoardHost.ts` 最小接入
- 在 `_mountWarAsync` 成功挂载 `warView` 至 `sceneLayer` 后调用：
  ```ts
  UiBridges_CanvasSurfaceBridge.setBoardActive(true);
  ```
- 在 `_unmountCurrentView` 完成卸载（无论正常切换还是 `resetForTest` / `uninstall`）时调用：
  ```ts
  UiBridges_CanvasSurfaceBridge.setBoardActive(false);
  ```
- **注意**：`BoardHost` 不直接调用 `DomHost.applyCanvasVisibility`，Canvas 显隐仍统一由 `EgretHost` Render Lease 驱动（因为 `BoardHost` 挂载时会持有 `"war-board"` lease）。

#### 3.2.3 `src/gamePanels/Manager.ts` 前景 Legacy 面板上报
- 在 `GamePanels_Manager` 新增轻量豁免集合与同步函数：
  ```ts
  const _yieldExemptPanelIdSet = new Set<string>();

  export function setYieldExemptPanelIds(panelIds: readonly string[]): void {
      _yieldExemptPanelIdSet.clear();
      for (const panelId of panelIds) {
          if (panelId) {
              _yieldExemptPanelIdSet.add(panelId);
          }
      }
      _syncLegacyForegroundPanelIds();
  }

  export function clearLegacyForegroundPanelReport(): void {
      UiBridges_CanvasSurfaceBridge.setActiveLegacyForegroundPanelIds([]);
  }

  function _syncLegacyForegroundPanelIds(): void {
      const activeIds: string[] = [];
      for (const [config, entry] of _runningEntryDict) {
          if (entry.kind !== "legacy") {
              continue;
          }
          if (config.layer === Graphics_Constants.DisplayLayerId.Bottom) {
              continue;
          }
          const panelId = config.panelId;
          if ((panelId == null) || (_yieldExemptPanelIdSet.has(panelId))) {
              continue;
          }
          activeIds.push(panelId);
      }
      UiBridges_CanvasSurfaceBridge.setActiveLegacyForegroundPanelIds(activeIds);
  }
  ```
- 在 `_runningEntryDict` 发生任何增删变化的位置统一调用 `_syncLegacyForegroundPanelIds()`：
  1. `openViaCachedPanel` / `openViaCreatePanel` 中 `addRunningPanel(...)` 之后；
  2. `doClose` 中 `_runningEntryDict.delete(config)` 之后（包括 `legacy` 与 `override` 切换关闭旧 `legacy`）；
  3. `_onOverrideSelfClosed` / `doOpen` 的 `override` 分支（覆盖 `legacy` 面板已关闭后的切换）；
  4. `_runningEntryDict` 的 `override` 启动前若刚关闭了 `legacy` 面板，已在 `doClose` 中同步完成。
- **默认值约定**：`Bottom` 层永远排除（背景层如 `LobbyBackgroundPanel`、`BwBackgroundPanel`、`UserLoginBackgroundPanel`、`WeBigDialogueBackgroundPanel`）。豁免名单由上层壳按需配置；`LegacyUiShell.install()` 默认配置：
  ```ts
  GamePanels_Manager.setYieldExemptPanelIds(["BroadcastPanel"]);
  ```
  后续在共存期逐批迁移单面板时，可按需增减该名单（例如替换某主页面时若仍保留旧壳常驻栏，可将其临时加入豁免名单）。

#### 3.2.4 `src/uiBridges/LegacyUiShell.ts` 接入与瘦身
- 在 `install()` 中：
  - 安装 `_uninstallDomHost = Stages_DomHost.install();`；
  - 配置 `GamePanels_Manager.setYieldExemptPanelIds(["BroadcastPanel"]);`；
  - 保留既有 `_releaseRenderLease = Stages_EgretHost.acquireRenderLease("legacy-ui-shell");`（`DomHost` 自动感知 lease > 0 并保持 `.egret-player` 可见）。
- 在 `uninstallForTest()` 中：
  - 释放 `_releaseRenderLease`；
  - 调用 `GamePanels_Manager.clearLegacyForegroundPanelReport()` 与 `GamePanels_Manager.setYieldExemptPanelIds([])`；
  - 调用 `_uninstallDomHost?.()`。
- 移除 `LegacyUiShell.ts` 内部直接操作 `#outLoadingLayer` / `#loadingTxt` 的 `_removeLoadingDom`、`_handleLangTextError`、`_waitForLegacyUiReadyWithRetry` 中的 DOM 拼接代码，改为复用 `Stages_DomHost.dismissLoadingOverlay()`、`Stages_DomHost.waitForLoadingRetry(...)` 与 `Stages_DomHost.showLoadingReloadRetry(...)`（保留无 DOM 环境重抛异常的既有语义）。

---

### 3.3 M3：`StageManager.ScreenAdapter` 双适配模式与 `stageScale` Legacy-only 解耦

#### 3.3.1 `src/stages/StageManager.ts`
- 新增导出类型与模式状态（默认值必须为 `"legacyScaled"`）：
  ```ts
  export type ScreenAdapterMode = "legacyScaled" | "viewport";

  let _screenAdapterMode: ScreenAdapterMode = "legacyScaled";
  ```
- 新增导出函数：
  ```ts
  export function getScreenAdapterMode(): ScreenAdapterMode {
      return _screenAdapterMode;
  }

  export function setScreenAdapterMode(mode: ScreenAdapterMode): void {
      if (_screenAdapterMode === mode) {
          return;
      }
      _screenAdapterMode = mode;
      _canvasBoundsInfo.isUpdated = false;
      if (_stage != null) {
          Egret_Egret.updateAllScreens();
      }
  }
  ```
- 修改 `setStageScale(scale: number)`：
  ```ts
  /** @deprecated Legacy-only (`"legacyScaled"` mode). Ignored in `"viewport"` mode and scheduled for removal with `internalLegacy.ts`. */
  export function setStageScale(scale: number): void {
      const s = Math.min(Math.max(Stages_Constants.Scale.MinScale, scale), Stages_Constants.Scale.MaxScale);
      if (getStageScale() !== s) {
          _stageScale = s;
          if (_screenAdapterMode === "legacyScaled") {
              _canvasBoundsInfo.isUpdated = false;
              Egret_Egret.updateAllScreens();
          }
      }
  }
  ```
- 修改 `init(stg: Egret_Egret.Stage, options?: { screenAdapterMode?: ScreenAdapterMode })`：
  - 若传入 `options?.screenAdapterMode`，在设置 `ScreenAdapter` 与 `_stage.setContentSize` 之前应用 `_screenAdapterMode = options.screenAdapterMode`。
- 修改 `ScreenAdapter.calculateStageSize`：
  ```ts
  class ScreenAdapter implements Egret_Sys.IScreenAdapter {
      public calculateStageSize(
          _scaleMode   : string,
          screenWidth  : number,
          screenHeight : number,
      ): Egret_Sys.StageSize {
          if (_screenAdapterMode === "viewport") {
              const width  = reviseStageDisplaySize(screenWidth);
              const height = reviseStageDisplaySize(screenHeight);
              return {
                  stageWidth    : width,
                  stageHeight   : height,
                  displayWidth  : width,
                  displayHeight : height,
              };
          }

          // Legacy-only scaled mode (960x540 design baseline * stageScale / 100).
          const scaler = getStageScale() / 100;
          if (screenWidth / screenHeight > RATIO_FOR_MIN_HEIGHT) {
              return {
                  stageWidth    : reviseStageDisplaySize(Stages_Constants.Dimension.DesignMinHeight * screenWidth / screenHeight * scaler),
                  stageHeight   : reviseStageDisplaySize(Stages_Constants.Dimension.DesignMinHeight * scaler),
                  displayWidth  : reviseStageDisplaySize(screenWidth),
                  displayHeight : reviseStageDisplaySize(screenHeight),
              };
          } else {
              return {
                  stageWidth    : reviseStageDisplaySize(Stages_Constants.Dimension.DesignWidth * scaler),
                  stageHeight   : reviseStageDisplaySize(Stages_Constants.Dimension.DesignWidth * screenHeight / screenWidth * scaler),
                  displayWidth  : reviseStageDisplaySize(screenWidth),
                  displayHeight : reviseStageDisplaySize(screenHeight),
              };
          }
      }
  }
  ```
- **导出辅助函数便于单测**：可导出 `calculateStageSizeForMode(mode, screenWidth, screenHeight, stageScale)` 纯函数供 Node VM 单元测试直接校验 `"legacyScaled"` / `"viewport"` 两种数学分支与偶数取整不变量（`reviseStageDisplaySize`）。
- *关于 `reviseStageDisplaySize` 的边界*：`screenWidth` / `screenHeight` 非法或 <= 0 时保持不出现负数（`Math.max(0, Math.floor(num))` 或保留原语义，注意原函数 `floor` 后奇数 `+1` 保证为偶数，符合 WebGL 偶数宽高约束）。

#### 3.3.2 `src/stages/EgretHost.ts`
- 新增启动选项类型：
  ```ts
  export interface EgretHostBootOptions {
      readonly screenAdapterMode?: Stages_StageManager.ScreenAdapterMode;
  }
  ```
- 扩展 `EgretHostRuntimeAdapter`（保持向后兼容默认值）：
  ```ts
  initStageManager     : (stage: Egret_Egret.Stage, options?: EgretHostBootOptions) => void;
  setScreenAdapterMode : (mode: Stages_StageManager.ScreenAdapterMode) => void;
  ```
  - 默认实现分别透传 `Stages_StageManager.init(stage, options)` 与 `Stages_StageManager.setScreenAdapterMode(mode)`。
- `boot(options?: EgretHostBootOptions)`：
  - 将 `options` 传给 `adapter.initStageManager(capturedStage, options)`；
  - 若 `_bootedStage != null` 且显式传入 `options?.screenAdapterMode`，调用 `adapter.setScreenAdapterMode(options.screenAdapterMode)`。
- 新增导出 `setScreenAdapterMode(mode: Stages_StageManager.ScreenAdapterMode): void` 透传至 `_runtimeAdapter.setScreenAdapterMode(mode)`。
- 在 `applyStageScale` 上添加 `@deprecated` JSDoc，标明仅在 `"legacyScaled"` 模式生效。

#### 3.3.3 `stageScale` Legacy-only 废弃标注（不删逻辑、不改行为）
在以下位置补充简短 JSDoc `@deprecated` 注释（明确注明随 `internalLegacy.ts` 退役一并移除，不新增 `uiScale`）：
- `src/appSessions/LocalSettingsStore.ts`：`LocalSettingsDisplaySlice.stageScale`；
- `src/appSessions/LocalSettingsController.ts`：`previewStageScale` / `commitStageScale` / `revertStageScale`；
- `src/users/views/UserSetStageScalePanel.ts`：文件/类顶部注释。

---

### 3.4 M4：`src/helpers/PointerInput.ts` 按 `pointerId` 的 `setPointerCapture` 捕获与配对释放

- **捕获状态集合**：
  ```ts
  const _capturedPointerIdSet = new Set<number>();
  ```
- **安全捕获与释放辅助函数**（能力探测 + `try/catch` 降级，兼容单测 Mock Canvas 及特殊浏览器态）：
  ```ts
  function _tryCapturePointer(pointerId: number): void {
      const canvas = _canvas;
      if ((canvas == null) || (typeof canvas.setPointerCapture !== "function")) {
          return;
      }
      try {
          canvas.setPointerCapture(pointerId);
          _capturedPointerIdSet.add(pointerId);
      } catch {
          // Synthetic events or detached canvases may reject pointer capture.
      }
  }

  function _tryReleasePointerCapture(pointerId: number): void {
      _capturedPointerIdSet.delete(pointerId);
      const canvas = _canvas;
      if ((canvas == null) || (typeof canvas.releasePointerCapture !== "function")) {
          return;
      }
      try {
          if ((typeof canvas.hasPointerCapture !== "function") || canvas.hasPointerCapture(pointerId)) {
              canvas.releasePointerCapture(pointerId);
          }
      } catch {
          // Browser may have already implicitly released the pointer capture.
      }
  }

  function _releaseAllPointerCaptures(): void {
      for (const pointerId of Array.from(_capturedPointerIdSet)) {
          _tryReleasePointerCapture(pointerId);
      }
      _capturedPointerIdSet.clear();
  }
  ```
- **接入点逐一对齐**：
  1. `onCanvasPointerDown`：在通过 `Helpers_InputGate.isPointerBlocked()` 和 `e.button === 2` 检查之后调用 `_tryCapturePointer(e.pointerId)`（**即使 `targetObject == null` 也只在有效按下时判断**——注意：只在 `targetObject != null` 或任意非右键按下时捕获？推荐在 `setPointerPressObject(pointerId, targetObject)` 之后、`targetObject != null` 时调用；若 `lastPressObject` 已存在且是不同对象，不影响同 `pointerId` 重复捕获，因为先按下通常已成对结束；或者更严谨地：仅在 `targetObject != null` 时捕获，避免在纯空白背景无目标时抢占后续事件）。
  2. `onCanvasPointerUp`：在通过 `isPointerBlocked()` 与 `e.button === 2` 检查后、分发 `ReleaseIn`/`ReleaseOut`/`Tap` 前后调用 `_tryReleasePointerCapture(e.pointerId)`（若先 `isPointerBlocked()` 返回了怎么办？`InputGate` 切到 blocked 时已通过订阅调用 `cancelAllActivePointers()`，其中会调用 `_releaseAllPointerCaptures()`；若 `e.button === 2` 则右键本就不捕获）。
  3. `onCanvasPointerCancel`：在 `setPointerPressObject(pointerId, undefined)` 处调用 `_tryReleasePointerCapture(pointerId)`。
  4. `onWindowPointerEnd`：在清理 `PointerPressObjectDict` 时同步调用 `_tryReleasePointerCapture(pointerId)`。
  5. `cancelAllActivePointers()`：开头先调用 `_releaseAllPointerCaptures()`（保证 `InputGate` 中途阻断、窗口 `blur`、`GameHidden` 触发时无残留捕获态）。
  6. `disable()`：在 `_canvas = undefined;` **之前**调用 `_releaseAllPointerCaptures()`（确保能拿到 `_canvas` 执行释放）。
  7. `resetForTest()`：在 `disable()` 之后调用 `_capturedPointerIdSet.clear()` 兜底。
- **不变量验证**：任何通过 `onCanvasPointerDown` 捕获的 `pointerId`，在正常抬起、取消、失焦、后台切换、`InputGate.pushPointerBlocker()` 或 `disable()` 后，`_capturedPointerIdSet` 必须归零且 `releasePointerCapture` 被配对调用。

---

## 4. `src/internal.ts` 导出顺序与 AST 边界守卫

### 4.1 `src/internal.ts` 导出位置约束（严防 TDZ）

已核实当前 `src/internal.ts` 关键导出行号：
- 第 21 行：`export * as UiBridges_MapPreviewBridge from "./uiBridges/MapPreviewBridge.ts";`
- 第 24 行：`export * as Stages_EgretHost from "./stages/EgretHost.ts";`
- 第 28 行：`export * as AuxiliaryTypes_ExternalStore from "./auxiliaryTypes/ExternalStore.ts";`
- 第 502 行：`export * as Stages_StageManager from "./stages/StageManager.ts";`
- 第 503 行：`export * as Stages_BoardHost from "./stages/BoardHost.ts";`
- 第 576 行：`export * as Stages_MapPreviewHost from "./stages/MapPreviewHost.ts";`

据此，新增的两个核心模块导出位置必须满足：
1. `export * as UiBridges_CanvasSurfaceBridge from "./uiBridges/CanvasSurfaceBridge.ts";`
   - **必须放在 `AuxiliaryTypes_ExternalStore`（第 28 行）之后**（因为模块顶层立即调用 `AuxiliaryTypes_ExternalStore.createExternalStore(...)`，若放在第 21–24 行 `UiBridges_MapPreviewBridge` 附近会触发 TDZ 错误）；建议紧跟 `AuxiliaryTypes_ExternalStore` 之后导出。
2. `export * as Stages_DomHost from "./stages/DomHost.ts";`
   - 依赖 `Stages_EgretHost`、`UiBridges_CanvasSurfaceBridge` 与 `UiBridges_MapPreviewBridge`，建议放在 `Stages_BoardHost` 之后或 `Stages_MapPreviewHost` 之后（确保所有依赖都在其上方）。
3. **双 Barrel 规则**：两个模块都属于 Core/Host 层，**只导出在 `src/internal.ts`**，绝不加入 `src/internalLegacy.ts`。`src/Main.ts` 仍保持仅动态导入 `./internalLegacy.ts`，`tests/internal-modules.test.mjs` 约束继续严格满足。

### 4.2 AST 边界守卫覆盖（`tests/infra-egret-boundary.test.mjs`）
- 在 `BOUNDARY_EXACT` 中新增：
  - `'src/uiBridges/CanvasSurfaceBridge.ts'`
- 同步在非空覆盖断言中增加：
  - `assert.ok(matchedFiles.has('src/uiBridges/CanvasSurfaceBridge.ts'), ...)`
- **说明**：`src/stages/DomHost.ts` 位于 `src/stages/`，需要操作 DOM 与订阅 `Stages_EgretHost`，不放入无宿主限制的 `BOUNDARY_EXACT`，但仍受 `tests/internal-modules.test.mjs` 守卫（禁止反向依赖 `internalLegacy.ts`）。

---

## 5. 分里程碑实施与验收清单（M1–M4）

### M1 — `index.html` 固定 5 层 DOM 骨架与 `CanvasSurfaceBridge`
- **新增 / 修改文件**：
  - `index.html`（新增 z-index CSS 变量、5 层固定叠层样式、`#tw-ui-root` / `#tw-modal-root` 空挂载根）
  - `src/uiBridges/CanvasSurfaceBridge.ts`（新增）
  - `src/internal.ts`（导出 `UiBridges_CanvasSurfaceBridge`，排在 `AuxiliaryTypes_ExternalStore` 之后）
  - `tests/infra-egret-boundary.test.mjs`（加入 `src/uiBridges/CanvasSurfaceBridge.ts`）
  - `tests/canvas-surface-bridge.test.mjs`（新增）
- **核心验收点**：
  - `index.html` 中 5 层 z-index 单调递增（`0 < 10 < 15 < 20 < 30 < 10000`），`#tw-ui-root` / `#tw-modal-root` 默认 `pointer-events: none`；
  - `isBoardActive` 单独为 `true` 时 `shouldYieldOpaquePage` 仍为 `false`；
  - `isMapPreviewActive === true` 或 `activeLegacyForegroundPanelIds.length > 0` 时 `shouldYieldOpaquePage === true`；
  - `activeLegacyForegroundPanelIds` 去重、字典序排序、冻结且语义等价时复用同一引用、不递增 `revision`；
  - `resetForTest()` 完整复位快照与监听器。
- **验证命令**：
  - `npm run check`
  - `node --experimental-vm-modules --test tests/canvas-surface-bridge.test.mjs tests/infra-egret-boundary.test.mjs tests/internal-modules.test.mjs`

### M2 — `Stages_DomHost` 宿主管理收口 + `BoardHost` / `GamePanels_Manager` / `LegacyUiShell` 接入
- **新增 / 修改文件**：
  - `src/stages/DomHost.ts`（新增）
  - `src/internal.ts`（导出 `Stages_DomHost`）
  - `src/stages/BoardHost.ts`（挂载/卸载时同步 `UiBridges_CanvasSurfaceBridge.setBoardActive`）
  - `src/gamePanels/Manager.ts`（前景 Legacy 面板过滤上报、豁免名单 API）
  - `src/uiBridges/LegacyUiShell.ts`（接入 `Stages_DomHost.install()`、配置默认豁免 `["BroadcastPanel"]`、复用 loading DOM 操作并在 `uninstallForTest` 清空上报）
  - `tests/dom-host.test.mjs`（新增）
  - `tests/board-host.test.mjs`（补充 `isBoardActive` 断言）
- **核心验收点**：
  - `Stages_EgretHost` `activeRenderLeaseCount` 归零时，`DomHost` 同步 `isCanvasActive=false` 并设 `visibility: hidden; pointer-events: none;`（验证未设置 `display: none`）；重新获取 lease 时恢复 `visibility: visible; pointer-events: auto;`；
  - `MapPreviewBridge` 开/关状态准确同步至 `CanvasSurfaceBridge.isMapPreviewActive`；
  - `GamePanels_Manager` 排除 `Bottom` 层与豁免名单（如 `BroadcastPanel`），override 接管面板不计入前景 Legacy 列表；
  - `LegacyUiShell` 复用 `Stages_DomHost` 的 `dismissLoadingOverlay` / `waitForLoadingRetry` / `showLoadingReloadRetry`，无 DOM 环境下重抛原错误。
- **验证命令**：
  - `npm run check`
  - `node --experimental-vm-modules --test tests/dom-host.test.mjs tests/board-host.test.mjs tests/internal-modules.test.mjs`

### M3 — `StageManager.ScreenAdapter` 双适配模式与 `stageScale` Legacy-only 解耦
- **修改 / 新增文件**：
  - `src/stages/StageManager.ts`（`ScreenAdapterMode`、`get/setScreenAdapterMode`、`calculateStageSizeForMode`、`init` 可选模式参数、`setStageScale` 模式门控）
  - `src/stages/EgretHost.ts`（`EgretHostBootOptions`、`setScreenAdapterMode`、`applyStageScale` `@deprecated` 标注）
  - `src/appSessions/LocalSettingsStore.ts`、`src/appSessions/LocalSettingsController.ts`、`src/users/views/UserSetStageScalePanel.ts`（补充 `@deprecated` Legacy-only 注释，不改逻辑）
  - `tests/stage-screen-adapter.test.mjs`（新增）
  - `tests/egret-host.test.mjs`（补充 `boot({ screenAdapterMode })` 与 `setScreenAdapterMode` 断言）
- **核心验收点**：
  - 默认模式为 `"legacyScaled"`，任意宽高比下计算结果与原逻辑逐像素一致；
  - `"viewport"` 模式下无论 `stageScale` 为何值，`stageWidth`/`stageHeight`/`displayWidth`/`displayHeight` 均为偶数且 1:1 对齐 CSS 视口宽高；
  - `"viewport"` 模式下调用 `setStageScale` 不触发 `Egret_Egret.updateAllScreens()`；
  - 切换模式时清空 `_canvasBoundsInfo.isUpdated` 缓存并触发 `updateAllScreens()`。
- **验证命令**：
  - `npm run check`
  - `node --experimental-vm-modules --test tests/stage-screen-adapter.test.mjs tests/egret-host.test.mjs`

### M4 — `Helpers_PointerInput` 按 `pointerId` 的 `setPointerCapture` 捕获与配对释放
- **修改文件**：
  - `src/helpers/PointerInput.ts`（`_capturedPointerIdSet`、安全捕获/释放、全部结束路径配对释放）
  - `tests/pointer-input.test.mjs`（扩展捕获/释放、多指独立、能力缺失降级、异常降级、`InputGate` 中途阻断释放用例）
- **核心验收点**：
  - 左键/触控按下命中目标时调用 `setPointerCapture(pointerId)`，右键按下或 `InputGate` 阻断时不捕获；
  - 多指同时按下时分别独立捕获与释放；
  - `pointerup`、`pointercancel`、`window pointerup/pointercancel`、`blur`、`GameHidden`、`InputGate` 中途阻断、`disable()` 均配对释放；
  - Mock Canvas 不实现 `setPointerCapture` 或调用抛错时，不阻断既有事件派发。
- **验证命令**：
  - `npm run check`
  - `node --experimental-vm-modules --test tests/pointer-input.test.mjs`

### 全量验收命令（所有里程碑完成后执行）
```powershell
npm run check
npm test
```

---

## 6. 风险与后续演进衔接

### 6.1 主要风险与缓解

| 风险 | 影响 | 缓解措施 |
|---|---|---|
| 共存期 Legacy 常驻面板漏入豁免名单 | 单面板渐进替换时，已迁 React 主页被旧常驻栏误触发 `shouldYieldOpaquePage` 隐藏 | 默认将 `Bottom` 层硬排除并默认豁免 `BroadcastPanel`；在 `CanvasSurfaceSnapshot.activeLegacyForegroundPanelIds` 中直接暴露触发让位的精确 `panelId` 列表，开发期一眼可定位 |
| `setPointerCapture` 在部分浏览器或无 DOM 测试中抛错 / 提前释放 | 报错中断 `pointerdown` 或 `pointerup` 事件派发 | 严格进行 `typeof === "function"` 探测、`hasPointerCapture` 检查与 `try/catch` 降级，并由 `_capturedPointerIdSet` 兜底统一清理 |
| `"viewport"` 模式下切换窗口尺寸时 `BoardCameraBridge` 坐标陈旧 | React 锚点菜单（如单位菜单）短暂错位 | `StageManager` 模式切换和 `setStageScale` 均清空 `_canvasBoundsInfo.isUpdated`；`BoardHost` / `MapPreviewHost` 已监听 `Egret.Event.RESIZE` 并触发 `BoardCameraBridge.notifyCameraChanged()` |
| 移动端键盘弹出时 `#TextInputContainer` 与 `#tw-ui-root` 叠层交互 | 共存期打开 React 表单时误触发旧输入容器 | `#TextInputContainer` 默认 `pointer-events: none` 且仅在 Legacy `UiTextInput` 聚焦时激活；React 原生 `<input>` / `<textarea>` 位于更高层 `#tw-ui-root` / `#tw-modal-root`，且 `Keyboard_KbManager` 已原生豁免可编辑 DOM 目标 |
| `BoardHost` 先于 `DomHost` 挂载或卸载时状态遗漏 | `isBoardActive` 短暂不同步 | `BoardHost` 直接向 `UiBridges_CanvasSurfaceBridge` 上报 `isBoardActive`，`DomHost.install()` 只负责同步 `EgretHost` 与 `MapPreviewBridge`；两者正交无安装顺序依赖 |

### 6.2 与后续阶段工作的衔接

1. **衔接阶段 A 第 4 点（路由参数可序列化与 `ActiveWarStore`）**：本文档已完成 DOM 层级与宿主生命周期收口，后续剥离 `AppScene` 中的运行期 `war` 实例时，`BoardHost` 与 `DomHost` 只需改订新的 `ActiveWarStore` 即可，`CanvasSurfaceBridge` 接口无需改动。
2. **衔接未来 `ReactUiShell`**：未来引入 React + Tailwind 后，新的 `ReactUiShell` 可零摩擦复用现有底座：
   - 挂载点直接取 `Stages_DomHost.getUiRoot()`（`#tw-ui-root`）与 `Stages_DomHost.getModalRoot()`（`#tw-modal-root`）；
   - 启动 Egret 时调用 `Stages_EgretHost.boot({ screenAdapterMode: "viewport" })`，棋盘与全屏 `MapPreviewHost` 自动获得 1:1 CSS 像素分辨率与锐度，彻底摆脱 `stageScale`；
   - 不透明 `<PageSurface>` 组件只需 `useSyncExternalStore(CanvasSurfaceBridge.subscribe, CanvasSurfaceBridge.getSnapshot)`，在 `shouldYieldOpaquePage === true` 时应用 `invisible pointer-events-none`（保留滚动与筛选态）即可；
   - React Modal 组件挂载时配对 `Helpers_InputGate.pushModalBlocker()`，彻底隔离底层棋盘点击、滚轮与快捷键；
   - 全部 Legacy 面板迁移完毕、删除 `internalLegacy.ts` 时，同步移除 `index.html` 的 `#TextInputContainer` / `#TransparentTouchLayer`、`StageManager` 的 `"legacyScaled"` 分支、`stageScale` 设置链路以及 `CanvasSurfaceBridge.activeLegacyForegroundPanelIds`。
