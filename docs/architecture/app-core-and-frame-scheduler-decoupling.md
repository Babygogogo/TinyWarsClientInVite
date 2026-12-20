# TinyWars `AppCore` 启动门禁与 `FrameScheduler` 解耦技术规格书

> **文档用途**：本文档为 TinyWars **无 React 前置阶段**「拆分 `AppCore` 就绪与 Egret `main` 资源加载门禁、解耦 `FrameScheduler` 对 Egret tick 的强绑定」的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖）。后续任意开发会话只需结合仓库根目录 `AGENTS.md` 与 `.agents/skills/tinywars-local-dev` 阅读本文档，即可按里程碑 **M1–M5** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 生成管线或旧 `.exml` 皮肤）。
>
> **范围边界**：
> - **纳入范围**：`src/Main.ts` 启动主控权反转、`src/helpers/FrameScheduler.ts` 分阶段唯一主脉冲、`src/tween/Executor.ts` 去 `Egret_*` 化、`src/timer/TimerModel.ts` 阶段接入、`src/egret/Web.ts` 最小 `externalTicker` 开关、`src/ResManager.ts` 三阶段幂等拆分、`src/stages/EgretHost.ts` 生命周期与 Render Lease 宿主化、`src/appSessions/AppCore.ts` 通用 `uiReady` 门禁、`src/uiBridges/LegacyUiShell.ts` 旧壳接入与失败恢复、以及 `tests/infra-egret-boundary.test.mjs` 与相关单测更新。
> - **明确不纳入范围**：不引入 React / Tailwind；不改动 `src/common/model/CommonModel.ts` 中的 3 个 `setInterval`（`TileAnimationTick` / `GridAnimationTick` / `StateIndicatorTick`）；不替换 `UiZoomableMap` 地图预览；不修改任何旧 Egret UI 面板外观。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

以下 7 条核心不变量已对齐完毕，编码期间必须全程严格遵守：

1. **启动主控权反转（`AppCore` 主控，`EgretHost` 从属）**：
   - `src/Main.ts` 改为普通 ESM 启动入口，**不再**继承 `Egret_Egret.DisplayObjectContainer`，也不再由 `Egret_Egret.runEgret({ entryClass: Main })` 触发应用启动。
   - Egret 的 `runEgret(...)`、`Stage` 初始化、`WebPlayer` 缓存与根容器挂载全部收口至 `Stages_EgretHost.boot()`。未来切换 React-First 模式时，`Main.ts` 仅需挂载 React 根组件，不必再重写启动骨架。
2. **`AppCore` 与 Egret 门禁彻底解耦**：
   - 移除 `AppSessions_AppCore.setRendererReady` / `getIsRendererReady` 这组耦合“渲染器”语义的接口。
   - 替换为与渲染引擎无关的通用 UI 壳就绪门禁：`setUiReady(isReady: boolean)` / `getIsUiReady()`，并在 `AppCoreBootstrapOptions` 中新增 `requireUiReadyForLobby?: boolean`（**默认 `false`，即不阻塞首次 `Login -> Lobby`**）。
   - **当前 Legacy 阶段**：启动时显式传入 `requireUiReadyForLobby: true`，待旧壳资源（`default.res.json` + `AllSkins.json` + `main` 组 `bg_002`）就绪后才置 `setUiReady(true)`，运行时体验与现状完全一致。
   - **未来 React-First 阶段**：不开启阻塞门禁（或 React 壳挂载即就绪），登录成功即刻进入大厅，**完全不等待 Egret 或 `bg_002`**。
3. **`ResManager` / `EgretHost` 彻底拆分“棋盘核心链”与“旧壳专属链”**：
   - 经全库检索确认：`WarView` / `FieldView` / `TileView` / `UnitView` / `CommonMapView` / `UiZoomableMap` **零依赖** `AllSkins.json` 和 `main` 资源组（`default.res.json` 中 `main` 组目前仅含一张大厅背景图 `bg_002`）。
   - 拆分后的独立阶段：
     - **棋盘核心链**：`EgretHost.boot()` + `ResManager.ensureConfigLoaded()`（仅加载 `default.res.json`）；
     - **旧壳专属链**：`ResManager.ensureLegacySkinsLoaded()`（仅加载 `AllSkins.json`）与 `ResManager.ensureLegacyMainGroupLoaded()`（仅加载 `main` 组 `bg_002`）。
   - 全部阶段必须**幂等、共享 in-flight Promise 去重、失败时立即清除 in-flight 占位以便后续重试**，且独立阶段失败不污染其他阶段状态。
   - `EgretHost` 暴露只读状态快照 `getSnapshot()` 与 `subscribe()`（遵循 `SceneStore` 风格），方便未来 React 壳观察加载状态。
4. **`FrameScheduler` 拥有唯一原生 `rAF` 主脉冲与统一单调时钟**：
   - 移除 `setExternalFrameDriver` 机制；`Helpers_FrameScheduler` 始终以原生 `requestAnimationFrame`（无 `rAF` 环境降级 `setTimeout`）作为**唯一**主帧泵。
   - 全应用统一使用单调时钟 `Helpers_FrameScheduler.getNow()`（优先 `performance.now()`，降级 `Date.now()`），彻底消除 `Egret.getTimer()`（自 Egret 启动起）与 `performance.now()`（自页面加载起）两套时钟纪元混用带来的 `delta` 跳变。
   - 支持固定三阶段执行顺序：`update -> preRender -> render`，同一阶段内按 `priority` **降序**执行（同优先级按注册顺序）。保证同帧严格有序：
     1. `update`：`CommonModel` 单位帧动画计时；
     2. `preRender`：`TimerModel`（内部 `Tween_Executor` priority `0` -> `UiSizerHelpers` priority `-1`）；
     3. `render`：`EgretHost` 挂载的 `Egret_Sys.SystemTicker.instance.update()`。
     因此布局（`UiSizerHelpers`）与缓动（`Tween_Executor`）依然严格在 WebGL 绘制前同帧结算，零 1 帧闪烁。
5. **Egret 退化为可挂起/恢复的 `render` 消费者（引用计数式 Render Lease）**：
   - `src/egret/Web.ts` 仅做最小非破坏性扩展：在 `RunEgretOptions` 中新增可选字段 `externalTicker?: boolean`（默认 `false`）；仅当 `externalTicker !== true` 时才调用内部 `startTicker(ticker)`。
   - `EgretHost.acquireRenderLease(owner: string): () => void` 管理活跃租约集合（与 `KbManager.pushBlocker()` 风格一致）：
     - 租约数 `0 -> 1`：向 `FrameScheduler` 的 `render` 阶段注册驱动回调以执行 `SystemTicker.instance.update()`；
     - 租约数 `1 -> 0`：立即取消注册该回调，实现**真正的零 WebGL 绘制、零 Egret 空转、零多余 `rAF`**；
     - 释放函数必须幂等（重复调用无副作用）；无 `FrameScheduler` 活跃消费者时主脉冲亦自动停止。
6. **`Tween_Executor` 彻底清除 `Egret_*` 依赖并升级边界守护**：
   - 经全库检索确认：`src/tween/Executor.ts:165` 是非 `src/egret/` 目录中**唯一**调用 `Egret_Egret.getTimer()` 的位置，且全库**无任何调用方**监听 `Tween_Executor` 的 `EventDispatcher` / `"change"` 事件。
   - 移除 `Tween_Executor` 对 `Egret_Egret.EventDispatcher` 与 `Egret_Egret.getTimer()` 的依赖，改用 `Helpers_FrameScheduler.getNow()` 并增加安全 `delta` 钳位（防止切后台或长时间空闲后首个 tween 瞬间完成）。
   - 将 `'src/helpers/FrameScheduler.ts'` 与 `'src/tween/Executor.ts'` 加入 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_EXACT`，由 AST 守卫永久锁定零 `Egret_*` / 零 UI 宿主依赖。
7. **Legacy 模式两处资源加载失败均可恢复（不静默卡死）**：
   - **登录界面显示前**（`ensureLegacyUiReady()`：加载 `default.res.json` / `AllSkins.json` 失败）：与 `CommonText` 加载失败一致，在 `#loadingTxt` 显示可点击的 **Retry** 按钮（直接重试未完成阶段，不必强制整页刷新）。
   - **登录界面已显示后**（`ensureLegacyMainResourcesReady()`：加载 `main` 组 `bg_002` 失败）：通过 `UiBridges_AppUiBridge.showConfirm` 提供明确的重试入口，重试成功后自动调用 `AppCore.setUiReady(true)` 放行首次大厅跳转，防止永久卡死在登录页。

---

## 2. 总体架构与启动时序图

### 2.1 模块依赖与驱动关系

```mermaid
flowchart LR
    subgraph Entry["入口与外壳层"]
        Main["src/Main.ts\n(普通 ESM 入口)"]
        LegacyShell["UiBridges_LegacyUiShell\n(当前旧壳: 持有 Render Lease)"]
        ReactShell["未来 React Shell\n(零 Egret 首屏)"]
    end

    subgraph HeadlessCore["Headless 核心域 (零 Egret_* / 零 UI)"]
        AppCore["AppSessions_AppCore\n(requireUiReadyForLobby / setUiReady)"]
        SceneStore["AppSessions_SceneStore"]
        FrameScheduler["Helpers_FrameScheduler\n(唯一 rAF + 单调时钟 + 三阶段)"]
        TimerModel["Timer_TimerModel"]
        CommonModel["Common_Model_CommonModel"]
        TweenExec["Tween_Executor\n(纯 TS, 无 EventDispatcher)"]
    end

    subgraph EgretHostLayer["Egret 引擎宿主层"]
        EgretHost["Stages_EgretHost\n(boot / ensure*Ready / acquireRenderLease)"]
        StageMgr["Stages_StageManager"]
        ResMgr["ResManager\n(config / legacySkins / legacyMain)"]
        EgretWeb["Egret_Web\n(externalTicker?: boolean)"]
        EgretTicker["Egret_Sys.SystemTicker"]
    end

    Main --> AppCore
    Main --> LegacyShell
    Main -.未来.-> ReactShell

    CommonModel -->|"phase: update"| FrameScheduler
    TimerModel -->|"phase: preRender"| FrameScheduler
    TweenExec -->|"getNow() + addTickCallback(0)"| TimerModel
    LegacyShell -->|"acquireRenderLease('legacy-ui-shell')"| EgretHost
    LegacyShell -->|"ensureLegacyUiReady / Main"| EgretHost
    LegacyShell -->|"setUiReady(true)"| AppCore
    ReactShell -.战局/预览按需.-> EgretHost

    EgretHost -->|"phase: render (租约>0)"| FrameScheduler
    EgretHost --> EgretWeb
    EgretHost --> EgretTicker
    EgretHost --> StageMgr
    EgretHost --> ResMgr
    AppCore --> SceneStore
```

### 2.2 双模式启动与按需唤醒时序

```mermaid
sequenceDiagram
    participant M as Main.ts
    participant AC as AppCore
    participant LS as LegacyUiShell
    participant EH as EgretHost
    participant RM as ResManager
    participant FS as FrameScheduler

    Note over M,FS: 模式一：当前 Legacy 模式（行为等价 + 失败可重试）
    M->>LS: install()（注册 LegacyUiBridgeAdapter / ScenePanelSync / Hud / Sizer）
    par 并行启动
        M->>EH: ensureLegacyUiReady()
        EH->>EH: boot()（runEgret externalTicker: true）
        EH->>LS: 持有 render lease -> 注册 render 阶段到 FS
        EH->>RM: ensureConfigLoaded()（default.res.json）
        EH->>RM: ensureLegacySkinsLoaded()（AllSkins.json）
    and
        M->>AC: bootstrap({ requireUiReadyForLobby: true, onStorageReady, onBeforeFirstLoginScene })
        AC->>AC: 初始化 Lang / Storage / Network / Models
    end
    Note over M,AC: onStorageReady 等待 boot() 完成后 applyStageScale()
    Note over M,EH: onBeforeFirstLoginScene 等待 ensureLegacyUiReady() 完成后移除 #outLoadingLayer
    Note over M,LS: 若 ensureLegacyUiReady() 失败 -> 在 #loadingTxt 显示 Retry（不触发 unhandledrejection）
    AC->>LS: gotoLogin() -> 展示 UserLoginPanel
    M->>EH: ensureLegacyMainResourcesReady()（main 组 bg_002）
    alt bg_002 成功
        M->>AC: setUiReady(true)
        AC->>LS: 若已登录 -> 放行 gotoLobby()
    else bg_002 失败
        M->>AC: 通过 AppUiBridge.showConfirm 提示重试
    end

    Note over M,FS: 模式二：未来 React-First 模式（零 Egret 启动大厅）
    M->>AC: bootstrap()（requireUiReadyForLobby 默认 false）
    AC-->>M: 登录成功即刻 gotoLobby()（不启动 Egret / 不拉 AllSkins / bg_002）
    Note over EH,FS: 仅在进入战局或打开交互式地图预览时调用：
    ReactShell->>EH: await ensureBoardReady()（boot + default.res.json）
    ReactShell->>EH: release = acquireRenderLease("war-board")
    Note over EH,FS: 离开战局/预览调用 release() -> 租约归零 -> 摘除 render 回调零空转
```

---

## 3. 逐模块详细设计契约

### 3.1 `src/helpers/FrameScheduler.ts`

- **职责**：全应用唯一 `requestAnimationFrame` 主帧泵 + 统一单调时钟 + 三阶段回调调度。
- **核心类型与 API**：

```ts
export type FramePhase = "update" | "preRender" | "render";

export interface FrameLoopOptions {
    phase?    : FramePhase; // 默认 "update"
    priority? : number;     // 默认 0；同阶段内按 priority 降序，相同按注册顺序
}

export interface FrameLoopHandle {
    cancel : () => void;
}

export interface FrameSchedulerClockAdapter {
    now           : () => number;
    scheduleFrame : (callback: (timestamp: number) => void, fallbackDelayMs: number) => () => void;
}

export function getNow(): number;
export function scheduleNextFrame(callback: (timestamp: number) => void, fallbackDelayMs?: number): () => void;
export function startFrameLoop(callback: (timestamp: number) => void, options?: FrameLoopOptions): FrameLoopHandle;
export function setClockAdapterForTest(adapter: FrameSchedulerClockAdapter | null): void;
export function resetForTest(): void;
```

- **行为契约**：
  1. **移除**旧的 `ExternalFrameDriver` 类型与 `setExternalFrameDriver()` 函数。
  2. **时钟归一化**：即使底层 `requestAnimationFrame` 回调传入的 `timestamp` 与 `performance.now()` 存在浏览器实现差异（如部分 Safari/嵌入式 WebView），`_runFrame()` 统一以 `_clockAdapter.now()` 采样一个单调非递减时间戳（`Math.max(_lastTimestamp, rawNow)`）广播给本帧全部回调，保证同一帧所有阶段看到完全一致的 `timestamp`。
  3. **固定阶段顺序**：`PHASE_ORDER = ["update", "preRender", "render"]`。同一帧内按阶段顺序依次执行快照列表；回调内调用 `cancel()` 必须立即生效（同一帧后续尚未执行到的该项不再执行）；回调内新注册的项从**下一帧**开始参与（或确保不破坏本帧迭代稳定性）。
  4. **单帧异常隔离**：单个回调抛错不能中断后续阶段（尤其是 `render`）或导致主帧泵永久停摆。
  5. **零消费者自动停泵**：当所有阶段活跃回调总数归零时立即取消挂起的 `rAF` / `setTimeout`，避免任何空转。
  6. **零 Egret 依赖**：严禁出现 `Egret_*`、UI 或宿主标识。

### 3.2 `src/tween/Executor.ts`、`src/timer/TimerModel.ts` 与 `src/ui/utils/UiSizerHelpers.ts`

1. **`src/tween/Executor.ts`**：
   - 移除 `import { Egret_Egret } from "../internal.ts"`；
   - 移除 `extends Egret_Egret.EventDispatcher`、`super()`、`addEventListener("change", ...)`、`dispatchEventWith("change")`（全库已验证无监听者；`TweenProps` 中若需保留向后兼容签名，可直接清理或忽略无用字段）；
   - 将 `_lastTime` 初始化从 `Egret_Egret.getTimer()` 改为 `Helpers_FrameScheduler.getNow()`；
   - 在 `Executor.tick(timeStamp)` 中增加安全 `delta` 保护：
     - 当 `AllTweens` 从空变为非空（刚注册首个 tween，或者长时间空闲恢复后首个 tick）时，将 `_lastTime` 重置为当前 `Helpers_FrameScheduler.getNow()`，使首帧 `delta = 0`（或极小值），避免切后台/长空闲后刚发起的动画瞬间跳变到终点；
     - `delta = Math.max(0, timeStamp - Executor._lastTime)`（防止极端情况下出现负 delta）。
2. **`src/timer/TimerModel.ts`**：
   - 将 `addTickCallback` 内部的 `Helpers_FrameScheduler.startFrameLoop(mainTick)` 显式指定为 `{ phase : "preRender" }`；
   - `addTickCallback` 保留既有优先级排序（`Tween_Executor` 使用默认 priority `0`，`UiSizerHelpers` 使用 priority `-1`），从而形成严格的：
     `CommonModel (update)` -> `Tween_Executor (preRender, 0)` -> `UiSizerHelpers (preRender, -1)` -> `Egret SystemTicker (render)`。
   - **可选但推荐**：补充 `removeTickCallback`（或在后续需要时导出）以便对称清理。
3. **`src/ui/utils/UiSizerHelpers.ts`**：
   - 保持 `Timer_TimerModel.addTickCallback(applyAutoSizerInfoDict, -1)` 不变，自动继承 `preRender` 阶段。
4. **`src/common/model/CommonModel.ts`**：
   - 维持 `Helpers_FrameScheduler.startFrameLoop(onTickForUnitAnimation)` 不变（默认落入 `"update"` 阶段）；
   - 不改动该文件中的 3 个 `setInterval`（不在本次范围）。

### 3.3 `src/egret/Web.ts`

- **最小非破坏性扩展**（仅 ~6 行改动）：
  1. 在 `RunEgretOptions` 接口中新增：
     ```ts
     externalTicker?: boolean;
     ```
  2. 在 `runEgret(options)` 函数第 311 行附近，将无条件调用 `startTicker(ticker);` 改为：
     ```ts
     if (!options.externalTicker) {
         startTicker(ticker);
     }
     ```
- **关键行为说明**：
  - `player.start()`（`src/egret/Web.ts:2114`）内部会同步执行 `initialize()` -> `new this.entryClass()` -> `this.stage!.addChild(rootContainer)`，因此 `entryClass` 的 `ADDED_TO_STAGE` 回调会在 `runEgret()` 内部**同步触发**，不依赖 `startTicker` 是否启动。
  - 当 `externalTicker: true` 时，`SystemTicker.instance.update()` 完全由外部 `FrameScheduler` 的 `render` 阶段调用驱动，不再存在 Egret 自带的 `rAF` 循环。
  - 既有默认值 `undefined` / `false` 保持 100% 向后兼容。

### 3.4 `src/ResManager.ts`

将当前耦合的 `init()` 与 `loadMainRes()` 拆分为三个相互独立、幂等、可重试的阶段：

```ts
export function ensureConfigLoaded(): Promise<void>;            // 仅加载 default.res.json（注册 VersionController 一次）
export function ensureLegacySkinsLoaded(): Promise<void>;       // 仅加载 AllSkins.json 并填充 _skinDict
export function ensureLegacyMainGroupLoaded(): Promise<void>;   // 仅加载 "main" 组（bg_002）

export function checkIsConfigLoaded(): boolean;
export function checkIsLegacySkinsLoaded(): boolean;
export function checkIsLoadedMainResource(): boolean;           // 保留既有函数名以兼容测试/调用方
export function getSkin(alias: string): Ui_Types_UiSkin.UiSkin | undefined;

// 兼容性处理：原 init() / loadMainRes() 如无外部调用可直接替换，或作为 thin wrapper 保留至 M5 清理。
```

- **行为契约**：
  1. **VersionController 单次注册**：在 `ensureConfigLoaded()` 首次执行前注册，重试时不重复注册。
  2. **in-flight Promise 去重 + 失败立即清理占位**：
     - 并发调用 `ensureConfigLoaded()` / `ensureLegacySkinsLoaded()` / `ensureLegacyMainGroupLoaded()` 共享同一个 Promise；
     - 任意阶段 reject 时，必须在 `finally` / `catch` 中将对应 `_*Promise = null` 且保持 `isLoaded = false`，确保下次调用能真正发起重试。
  3. **独立错误边界**：`ensureLegacySkinsLoaded()` 仅在 `ensureConfigLoaded()` 成功后调用（因为走 `Egret_Res.getResByUrl`）；`ensureLegacyMainGroupLoaded()` 同样依赖 `ensureConfigLoaded()`。某个旧壳阶段失败不得污染 `_isConfigLoaded`。
  4. **不耦合 UI 弹窗**：`ensureLegacyMainGroupLoaded()` 失败时**只** `Logger.error` 并 `reject(reason)`，**不再**直接调用 `UiBridges_AppUiBridge.showToast(...)`——重试提示策略统一由上层编排（`Main.ts` / `LegacyUiShell`）决定，避免职责混乱与重复弹窗。
  5. **注意 `Egret_Res.loadGroup("main")` 失败语义**：原实现直接 `reject()`（丢弃 `reason`），重构后应透传 `reason` 以便日志与排查。

### 3.5 `src/stages/EgretHost.ts`

升级为完整的 Egret 引擎宿主（管理启动、分阶段资源就绪、只读状态快照与 Render Lease）：

```ts
export interface EgretHostSnapshot {
    readonly isBooted                 : boolean;
    readonly isConfigLoaded           : boolean;
    readonly isLegacySkinsLoaded      : boolean;
    readonly isLegacyMainLoaded       : boolean;
    readonly activeRenderLeaseCount   : number;
    readonly isRenderLoopAttached     : boolean;
    readonly revision                 : number;
}

export type EgretHostListener = (snapshot: EgretHostSnapshot) => void;

export function boot(): Promise<Egret_Egret.Stage>;
export function ensureBoardReady(): Promise<Egret_Egret.Stage>;
export function ensureLegacyUiReady(): Promise<Egret_Egret.Stage>;
export function ensureLegacyMainResourcesReady(): Promise<void>;

export function acquireRenderLease(owner: string): () => void;
export function getActiveRenderLeaseOwners(): string[];

export function applyStageScale(scale: number): void;
export function getWebPlayer(): WebPlayer | null;
export function checkIsWebGl(): boolean;
export function isBooted(): boolean;

export function getSnapshot(): EgretHostSnapshot;
export function subscribe(listener: EgretHostListener): () => void;

// 测试注入与重置（Node VM 无 DOM/WebGL 单测使用）
export function resetForTest(): void;
export function setRuntimeAdapterForTest(adapter: EgretHostRuntimeAdapter | null): void;
```

- **行为契约**：
  1. **`boot()` 内部封装极简 `EntryRoot`**：
     - 内部定义一个私有 `class EgretEntryRoot extends Egret_Egret.DisplayObjectContainer`，在 `this.once(ADDED_TO_STAGE, ...)` 中 resolve `stage`；
     - 调用 `Egret_Egret.runEgret({ renderMode: "webgl", audioType: 0, externalTicker: true, entryClass: EgretEntryRoot, calculateCanvasScaleFactor: ... })`；
     - 立即执行 `initWebPlayer()` 与 `Stages_StageManager.init(stage)`（保证 `boot()` 返回时 `StageManager.getStage()` 必定可用）；
     - 幂等 + in-flight 去重；若 `runEgret` 同步抛错或未拿到 `stage`，清理 in-flight 状态并 reject。
  2. **组合阶段语义**：
     - `ensureBoardReady()`：`await boot()` 后 `await ResManager.ensureConfigLoaded()`；
     - `ensureLegacyUiReady()`：`await ensureBoardReady()` 后 `await ResManager.ensureLegacySkinsLoaded()`；
     - `ensureLegacyMainResourcesReady()`：`await ensureConfigLoaded()` 后 `await ResManager.ensureLegacyMainGroupLoaded()`（若尚未 `ensureBoardReady()` 可内部先 `await ensureBoardReady()` 保证 `VersionController` 和 stage 已初始化）。
     - 注：为兼容当前 Legacy 并行加载，如果 `boot()` 已完成，`ensureConfigLoaded()` / `ensureLegacySkinsLoaded()` / `ensureLegacyMainGroupLoaded()` 均按需幂等执行；不会重复下载。
  3. **Render Lease 引用计数**：
     - 使用 `Map<symbol, string>`（或自增 token `Map<number, string>`）记录活跃租约，支持同一 `owner` 重复申请各自独立释放，避免误删。
     - 租约总数 `0 -> 1` 时调用 `Helpers_FrameScheduler.startFrameLoop(() => runtimeAdapter.tickEgret(), { phase : "render" })`；
     - 租约总数 `1 -> 0` 时调用句柄 `.cancel()` 并清空句柄；
     - 释放函数带 `isReleased` 守卫，保证重复调用幂等；
     - **即使在 `boot()` 完成前申请了租约**，也应先记录租约计数，并在 `boot()` 完成后（或回调内判断 `isBooted`）安全执行 `SystemTicker.instance.update()`。建议仅在 `isBooted && leaseCount > 0` 时挂载 `render` 回调，两者状态变化均统一经过 `_syncRenderLoopAttachment()` 决策。
  4. **状态快照与订阅**：每次状态变更递增 `revision` 并冻结新 snapshot 对象（风格对齐 `AppSessions_SceneStore`），广播给当前监听器副本，防止回调内增删监听引发异常。
  5. **移除旧 `installFrameDriver()` 与 `initStage()` / `loadMainResources()`**：统一由 `boot()` / `ensure*Ready()` / `acquireRenderLease()` 替代。

### 3.6 `src/appSessions/AppCore.ts`

- **改动范围极小、保持 100% Headless（零 `Egret_*` / 零 `ResManager` / 零 `Stages_*`）**：
  1. `AppCoreBootstrapOptions` 新增：
     ```ts
     /**
      * 为 true 时，首次 Login -> Lobby 跳转必须等待外部调用 setUiReady(true)。
      * 默认为 false（不阻塞，适用于未来 React-First 壳）。
      */
     requireUiReadyForLobby?: boolean;
     ```
  2. 状态变量与公开 API 替换：
     - 移除 `_isRendererReady`、`setRendererReady()`、`getIsRendererReady()`；
     - 新增 `_requireUiReadyForLobby = false`、`_isUiReady = false`；
     - 导出 `setUiReady(isReady: boolean): void` 与 `getIsUiReady(): boolean`；
     - 在 `bootstrap(options)` 中写入 `_requireUiReadyForLobby = options.requireUiReadyForLobby === true`（注意在读取前不可覆盖可能在 `bootstrap` 开始前已调用的 `setUiReady(true)`）；
     - 门禁判定改为：
       ```ts
       function _checkCanFirstGoToLobby(): boolean {
           return (!_hasOnceWentToLobby)
               && (Users_Model.getIsLoggedIn())
               && ((!_requireUiReadyForLobby) || (_isUiReady));
       }
       ```
     - `resetForTest()` 同步重置 `_requireUiReadyForLobby = false` 与 `_isUiReady = false`。
  3. **既有重连与登出语义完全保留**：
     - 断线重连后（`_hasOnceWentToLobby === true`）仍走 `reqMpwCommonSyncWar` + `recoverOnReconnect`，不会误重进大厅；
     - 登出后仍重置 `_hasOnceWentToLobby = false` 并跳回登录。

### 3.7 `src/Main.ts` 与 `src/uiBridges/LegacyUiShell.ts`

- **`src/uiBridges/LegacyUiShell.ts`**：
  - 在 `install()` 中（保持既有幂等守卫）：
    - 保留 `LegacyUiBridgeAdapter.install()`、`LegacyScenePanelSync.install()`、`BwWarHudCoordinator.init()`、`UiSizerHelpers.init()`；
    - 申请并持有 Legacy 全时渲染租约：`Stages_EgretHost.acquireRenderLease("legacy-ui-shell")`，并导出 `uninstallForTest()` 或保留卸载能力供后续彻底切 React 壳时释放。
  - 提供辅助函数 `loadLegacyMainResourcesWithRetry()`（或放在 `Main.ts` 的 Legacy 启动编排中），负责调用 `Stages_EgretHost.ensureLegacyMainResourcesReady()`，失败时调用 `UiBridges_AppUiBridge.confirmAsync` / `showConfirm` 提示重试；重试成功调用 `AppSessions_AppCore.setUiReady(true)`。
- **`src/Main.ts`**（普通 ESM 入口，立即执行 `void startLegacyApp()`）：
  1. 设置 `#logoCon` 背景图；
  2. 调用 `UiBridges_LegacyUiShell.install()`（在任何 `SceneStore` 变更和 `AppCore` 引导前安装好桥接、场景同步与 Render Lease）；
  3. 并行发起 `const legacyUiReadyPromise = Stages_EgretHost.ensureLegacyUiReady()`（**立刻挂载 `.catch(() => undefined)` 兜底或在 `onBeforeFirstLoginScene` 内统一处理，防止 `AppCore` 因 `CommonText` 失败提前 return 时触发全局 `unhandledrejection` 弹窗**）；
  4. 调用 `AppSessions_AppCore.bootstrap({ requireUiReadyForLobby: true, onLangTextError, onStorageReady, onBeforeFirstLoginScene })`：
     - `onStorageReady`：`await Stages_EgretHost.boot()`（确保 `StageManager` 已就绪），再 `Stages_EgretHost.applyStageScale(LocalData_Storage.getStageScale())`；
     - `onBeforeFirstLoginScene`：等待 `legacyUiReadyPromise`；若失败，在 `#loadingTxt` 显示可点击 Retry 按钮（点击后重新执行 `ensureLegacyUiReady()`，成功后继续移除 `#outLoadingLayer` 并进入后续流程）；成功后移除 `#outLoadingLayer`；
  5. 若 `didLangTextFail` 或 `ensureLegacyUiReady()` 最终未成功（用户未点击 Retry 成功），不继续推进 `main` 组加载；
  6. 异步执行 `main` 组加载与重试循环：
     - 成功 -> 调用 `AppSessions_AppCore.setUiReady(true)`；
     - 失败 -> 通过 `UiBridges_AppUiBridge.confirmAsync(...)` 弹窗询问重试（确认则重新调用 `Stages_EgretHost.ensureLegacyMainResourcesReady()`，成功则置 `setUiReady(true)`；取消则记录警告，不静默挂死、不抛未捕获异常）。
  - **重要顺序细节**：第 6 步**不能**阻塞 `UserLoginPanel` 的展示（第 4 步返回前 `gotoLogin()` 已经打开登录页），让用户在 `bg_002` 下载期间即可看到并操作登录页。

---

## 4. 分阶段实施里程碑（M1–M5）与验收矩阵

每个里程碑独立可提交、独立通过 `npm run check` 与对应聚焦单测。

| 里程碑 | 核心目标 | 涉及源码文件 | 新增 / 更新测试 | 验收标准 |
| :--- | :--- | :--- | :--- | :--- |
| **M1** | `FrameScheduler` 升级为唯一原生 `rAF` + 统一单调时钟 + 三阶段调度，移除 `ExternalFrameDriver` | `src/helpers/FrameScheduler.ts` | 新增 `tests/frame-scheduler.test.mjs` | 1. 阶段严格按 `update -> preRender -> render` 执行，同阶段按 `priority` 降序；<br>2. 同帧内所有回调共享同一单调时间戳；<br>3. 回调内 `cancel()` 立即生效，新注册不破坏当前帧迭代，单回调抛错不中断后续阶段与帧泵；<br>4. 全部句柄取消后帧泵停止（零 `rAF` 悬挂）。 |
| **M2** | `Tween_Executor` 彻底去除 `Egret_*` 依赖 + `TimerModel` 挂 `preRender` + AST 边界守护扩容 | `src/tween/Executor.ts`<br>`src/timer/TimerModel.ts`<br>`tests/infra-egret-boundary.test.mjs` | 新增 `tests/tween-executor.test.mjs`（或在 `frame-scheduler.test.mjs` 联合验证顺序）<br>更新 `tests/infra-egret-boundary.test.mjs` | 1. `src/tween/Executor.ts` 零 `Egret_*` 引用；<br>2. 长时间空闲/从空列表恢复后启动新 tween 首帧 `delta` 不跳变；<br>3. 真实顺序验证：`CommonModel(update)` -> `Tween_Executor(preRender, 0)` -> `UiSizerHelpers(preRender, -1)` -> `render`；<br>4. `tests/infra-egret-boundary.test.mjs` 通过（已覆盖 `FrameScheduler.ts` 与 `Executor.ts`）。 |
| **M3** | `Web.ts` 支持 `externalTicker` + `ResManager` 三阶段幂等拆分 + `EgretHost` 宿主化与 Render Lease | `src/egret/Web.ts`<br>`src/ResManager.ts`<br>`src/stages/EgretHost.ts` | 新增 `tests/egret-host.test.mjs` | 1. `externalTicker: true` 时 `runEgret` 不自启 `startTicker`；<br>2. `ResManager` 三阶段幂等、并发 in-flight 去重、失败清占位可重试、不直接弹 Toast；<br>3. `EgretHost.acquireRenderLease` 验证：`0 -> 1` 挂入 `render`、`1 -> 0` 摘除、多 owner 独立释放、重复释放幂等；<br>4. `EgretHost.getSnapshot()` / `subscribe()` revision 单调递增；<br>5. `ensureBoardReady()` 不触发 `AllSkins.json` / `main` 组加载。 |
| **M4** | `AppCore` 门禁解耦（`setRendererReady` -> `setUiReady` + `requireUiReadyForLobby` 默认 `false`） | `src/appSessions/AppCore.ts` | 更新 `tests/app-core-bootstrap.test.mjs` | 1. 默认 `bootstrap()`（`requireUiReadyForLobby` 缺省/`false`）下，登录成功即刻进入 `Lobby`，无需调用 `setUiReady(true)`；<br>2. `requireUiReadyForLobby: true` 下，完整覆盖“先登录再 `setUiReady`”、“先 `setUiReady` 再静默登录”、“重连不重进 Lobby”、“登出重置后再登录”全场景；<br>3. 真实 `internal.ts` 图无头 Node VM 测试通过且零 `Egret_*` / `ResManager` / `Stages_*` 访问。 |
| **M5** | `Main.ts` 启动主控权反转 + `LegacyUiShell` 持有租约与失败恢复 + 全量回归 | `src/Main.ts`<br>`src/uiBridges/LegacyUiShell.ts` | 更新 `tests/app-core-bootstrap.test.mjs` 中 `LegacyUiShell` 用例（补充 Render Lease 断言） | 1. `Main.ts` 不再继承 `DisplayObjectContainer`；<br>2. 模拟 `ensureLegacyUiReady()` 失败时 `#loadingTxt` 显示 Retry 且点击后可恢复；<br>3. 模拟 `bg_002` 失败时经 `AppUiBridge` 提示重试且重试成功可进入 Lobby；<br>4. `npm run check`、`npm test`、`npm run build` 全绿；<br>5. 浏览器实机验证登录 -> 大厅 -> 战场进出 -> 缓动/布局动画无闪烁、无控制台报错。 |

### 统一校验命令（Windows PowerShell）

```powershell
# 类型检查
npm run check

# 聚焦单测（按当前里程碑选择）
node --experimental-vm-modules --test tests/frame-scheduler.test.mjs
node --experimental-vm-modules --test tests/tween-executor.test.mjs
node --experimental-vm-modules --test tests/egret-host.test.mjs
node --experimental-vm-modules --test tests/app-core-bootstrap.test.mjs
node --experimental-vm-modules --test tests/infra-egret-boundary.test.mjs

# M5 收尾全量回归
npm test
npm run build
```

---

## 5. 风险、踩坑点与长期演进约定

1. **`Egret_Web.WebMiscHelper.isRunning` 为一次性全局标记**：
   - `runEgret()` 内部在首次启动后将 `isRunning` 置为 `true` 且不支持销毁重建第二个实例。因此 `EgretHost.boot()` 只能执行一次；休眠/唤醒一律通过 **Render Lease** 控制是否挂载到 `FrameScheduler` 的 `render` 阶段，而非反复调用 `runEgret()`。
2. **0 租约休眠时 Egret 内部定时器的同步暂停语义**：
   - `Egret_Egret.setTimeout` / `setInterval` / `callLater` / `ENTER_FRAME` 均挂在 `SystemTicker.instance.update()` 上。租约归零摘除 `render` 后，上述机制会同步暂停。这是符合“Egret 仅负责棋盘与地图预览”预期的，但**严禁**任何非 Egret 逻辑（网络、心跳、React 业务动画、通用弹窗）依赖 `Egret_Egret.setTimeout` / `callLater`。
3. **`Tween_Executor` 切后台与长空闲防跳变**：
   - 浏览器标签页切后台期间 `rAF` 暂停，恢复后第一帧 `timeStamp - _lastTime` 可能高达数分钟。除空队列恢复重置 `_lastTime` 外，还需留意未来若要对单帧 `delta` 做上限钳位，不要影响既有 `wait(4000)` 类长延时飘字在正常前后台切换时的语义（建议仅在队列从空变非空时重置 `_lastTime`，或按实际需要设定合理保护策略并在单测中锁定）。
4. **并行启动的 `unhandledrejection` 风险**：
   - `Main.ts` 在 `AppCore.bootstrap()` 启动全局 `window.addEventListener("unhandledrejection", ...)` 的同时并行调用 `EgretHost.ensureLegacyUiReady()`。若 `CommonText` 失败提前 return，或 `ensureLegacyUiReady()` 先 reject，未被及时挂载捕获处理的 Promise 会触发 `AppCore` 的全局报错弹窗。**务必**在创建 `legacyUiReadyPromise` 时立即以 `Result` 形式包装错误（例如 `.then(ok, err => ({ ok: false, error: err }))`）供后续 UI 恢复分支显式消费。
5. **与既有 `AppCore` 文本资源的顺序约束**：
   - `onStorageReady` 必须在 `EgretHost.boot()` 完成后再调用 `applyStageScale()`，否则 `StageManager.getStage()` 尚未初始化会抛异常。
   - `LegacyUiShell.install()` 必须在 `AppCore.bootstrap()` 之前完成，确保 `Networks_Manager.setFeedbackHandler` 和 `gotoLogin()` 触发的面板同步/弹窗桥接已就绪。
6. **多语种提示文案约束**：
   - 若 Retry 按钮或 `bg_002` 失败确认弹窗需要文案，优先复用 `Lang_TextType` 中已有的通用重试/加载失败词条或保留最小英文 fallback（避免在 `#loadingTxt` 尚未加载完 `CommonText` 时调用 `Lang_Utils.getText` 抛错）。如需新增词条，须遵循 `AGENTS.md` 通过 `langTextGenerator/publish.bat` 生成，绝不手改 `src/lang/TextType.ts` / `CommonText.json`。
7. **后续前置工作衔接**：
   - 本规格落地后，紧接着可无阻塞推进：
     - ① `WarView` 动态安全区（Safe Insets）与 `MapPreviewViewportController`（基于 `EgretHost.ensureBoardReady()` + `acquireRenderLease("map-preview")`）；
     - ② `index.html` 的 `touch-action: none` 收敛与 `PointerInput` blocker；
     - ③ 协议层 `request_id` 与 `CachedDataAccessor` 失败 reject/订阅强化。
