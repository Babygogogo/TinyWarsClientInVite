# TinyWars 本地偏好响应式收口与地图预览宿主补强技术规格书

> **文档用途**：本文档为 TinyWars **引入 React + Tailwind 之前（阶段 A 第 3 点）**「`LocalSettingsStore` 纯值不可变切片投影、`LocalSettingsController` 无 UI 命令与副作用收口、`MapPreview` 全屏交互定位确立与 `SafeAreaInsets` / 遮罩补强、`MapPreviewActions` 无 UI 抽离与 `CommonShowMapPanel` 瘦身复用」的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖）。后续任意开发会话只需结合仓库根目录 [AGENTS.md](../../AGENTS.md) 与本文档，即可按里程碑 **M1–M4** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 生成管线、旧 `.exml` 皮肤或 `index.html`）。
>
> **范围边界**：
> - **纳入范围（M1–M4）**：
>   1. **M1 — `LocalSettingsStore` 纯值不可变切片投影与被动同步**：新增 `src/appSessions/LocalSettingsStore.ts`（复用 `AuxiliaryTypes_ExternalStore`），按 5 个独立冻结切片（`audio` / `graphics` / `replay` / `mapEditor` / `display`）投影 15 个全局本地偏好；在 `src/localData/Storage.ts`、`src/sounds/SoundPlayer.ts` 接入被动同步写入钩子，并在 `src/appSessions/AppCore.ts` 完成启动 hydrate 与 `resetForTest()` 复位。
>   2. **M2 — `LocalSettingsController` 无 UI 命令与副作用收口 + 5 个旧设置面板改调统一入口**：新增 `src/appSessions/LocalSettingsController.ts`，统一收口动画 tick 启停、天气动画通知派发、音频预览/提交与落盘、屏幕方向持久化及 APK 注入、`StageScale` 预览/提交/取消回滚、回放与地图编辑器本地开关；通过可注册 `StageScaleApplier`（由 `UiBridges_LegacyUiShell.install()` 绑定至 `Stages_EgretHost.applyStageScale`）保持零 `Stages_*` 依赖；重构 5 个旧设置面板改为调用统一命令入口。
>   3. **M3 — `MapPreview` 全屏交互定位确立、`MapPreviewBridge` `SafeAreaInsets` 补齐与 `MapPreviewHost` 全屏底层遮罩**：确立「静态缩略图走 `VisualAssets_MapThumbnailRenderer` + 交互式预览统一为全屏模式」的长期渲染分工；复用 `UiBridges_BoardCameraBridge` 的 `SafeAreaInsets` / `StagePadding` / `resolveSafeAreaInStage` 扩展 `MapPreviewBridge`；在 `MapPreviewHost` 增加与 `BoardHost` 零耦合的可配置全屏底层遮罩（吞掉透穿点击与滚轮）以及 `RESIZE` 监听重算逻辑。
>   4. **M4 — `AppUiBridge.showUserInfo` 补齐、无 UI `MapPreviewActions` 抽离与 `CommonShowMapPanel` 复用瘦身**：在 `AppUiBridge` 与 `LegacyUiBridgeAdapter` 补充 `showUserInfo(userId)`；新增 `src/uiBridges/MapPreviewActions.ts`，抽离 `generateRevisedMapRawData`、标题/可用性元信息计算及 5 项预览操作（查看作者、游玩、编辑、评分、看回放）；让 `CommonShowMapPanel.ts` 直接复用该模块，保留其 `.exml` 与自身 `_uiZoomMap` 渲染层不动。
> - **明确不纳入范围**：
>   - 不引入 React / Tailwind 及其 Vite 插件，不改动 `vite.config.ts` 或 `package.json`；
>   - 不修改 `index.html`（`#TextInputContainer`、`#TransparentTouchLayer`、`#outLoadingLayer`）或 `StageManager.ScreenAdapter` 的 `fixedWidth` 适配模式；
>   - 不修改 `CommonShowMapPanel.exml`，也不将 Legacy `CommonShowMapPanel` 的 `_uiZoomMap` 渲染迁往 `MapPreviewHost`；
>   - 不实现单 Canvas 内的局部 DOM 矩形嵌入与裁剪遮罩（`MapPreviewHost` viewport crop）；
>   - 不将语言（已在 `AppSessions_LangStore`）、认证凭据（`account` / `password` / `rememberPassword` / `silentLoginToken`）或动态 key 持久化数据（`mpwOverridingSkinIdArray` / `rwOverridingSkinIdArray` / `mpwBoardViewTransformId` / `rwBoardViewTransformId` / `spwBoardViewTransformId` / `isAutoTourneyNotified`）塞入 `LocalSettingsStore`；
>   - 不触碰后端、`CommonProto.proto`、`requestId` RPC、`WarHudStore` 或 `GamePanels_Dict` 懒加载拆分。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

以下 8 条不变量已在方案对齐（`/grill-me`）阶段确认，实现期间必须严格遵守：

1. **零 React / 零 Egret / 零宿主 UI 边界**：
   - `src/appSessions/LocalSettingsStore.ts` 与 `src/appSessions/LocalSettingsController.ts`（位于 `src/appSessions/`，自动落入 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_PREFIXES` 守卫）以及 `src/uiBridges/MapPreviewBridge.ts`、`src/uiBridges/MapPreviewActions.ts`（位于 `BOUNDARY_EXACT`）均不得引用 React、Tailwind、`Egret_*`、`Ui_*`、`GamePanels_*`、`Stages_*`、`ResManager`、`FloatText` 或任何视图模块。
   - `LocalSettingsController` 通过可注册的 `StageScaleApplier` 回调（由 `UiBridges_LegacyUiShell.install()` 绑定至 `Stages_EgretHost.applyStageScale`）解耦 `Stages_*`；`MapPreviewActions` 打开地图作者页必须走 `UiBridges_AppUiBridge.showUserInfo(userId)`。
2. **`useSyncExternalStore` 快照引用稳定性与切片结构共享**：
   - `LocalSettingsStore` 复用 `AuxiliaryTypes_ExternalStore.createExternalStore`，5 个切片（`audio` / `graphics` / `replay` / `mapEditor` / `display`）各自做浅比较与 `Object.freeze`；未变化切片必须严格复用旧冻结引用（`Object.is`）。
   - `MapPreviewBridge.getSnapshot()` 同理返回冻结不可变快照；底层未发生语义变化时重复调用必须返回同一引用。
3. **音频「实时生效值」与 `stageScale`「已确认持久化值」分离语义**：
   - `audio` 切片始终反映当前实际生效的 WebAudio 音量与静音状态；音频命令支持可选 `{ persist?: boolean }`（默认 `true`），拖动滑块时传 `{ persist: false }` 仅更新 WebAudio 增益与内存快照、避免高频写 Cookie/Storage，松手/确认/关闭时传 `{ persist: true }` 或调用 `persistAudioSettings()` 落盘。
   - `display.stageScale` 严格反映已确认持久化值；未确认草稿值保留在调用方本地状态或预览流程中，由 `previewStageScale(scale)` / `commitStageScale(scale)` / `revertStageScale()` 负责实时预览、确认落盘与取消回滚，绝不将草稿值写入持久化快照。
4. **被动同步防漂移**：
   - `LocalData_Storage` 中纳入范围的 15 个全局偏好 setter 必须同步更新 `LocalSettingsStore`；`Sounds_SoundPlayer` 的 6 个音量/静音内存 setter 必须同步更新 `audio` 切片。即使遗留代码绕过 `LocalSettingsController` 直接写入底层存储或音频层，Store 快照也不会与真实运行态漂移。
5. **`MapPreview` 长期渲染分工不变量**：
   - 卡片、列表、房间详情、存档槽、邮件附件等页内静态预览统一使用纯 Canvas2D 的 `VisualAssets_MapThumbnailRenderer` 输出 `<img>`（零 Egret、零 z-index 冲突、天然适配 Tailwind 响应式布局）。
   - 需要拖动、缩放、旋转、镜像的交互式地图预览统一约定为**全屏预览模式**（底层全屏 `MapPreviewHost` + 顶层透明 React 控制栏），不在单 Canvas 上实现局部 DOM 矩形裁剪。
6. **`MapPreviewHost` 与 `BoardHost` 零耦合遮罩隔离**：
   - `MapPreviewHost` 打开时在 `Hud1` 底层自带全屏可配置背景遮罩（默认深色半透明压暗并开启触摸拦截吞掉透穿到底层 `Scene` 棋盘的点击与滚轮），支持 `backdrop?: { enabled?: boolean; color?: number; alpha?: number } | null` 配置。
   - `MapPreviewHost` 与 `BoardHost` 保持完全解耦，零互相引用。
7. **`MapPreviewActions` 单一事实来源（SSOT）与旧面板零视觉回归**：
   - `CommonShowMapPanel` 中的 `generateRevisedMapRawData`、标题/可用性元信息计算及 5 项动作（查看作者、游玩、编辑、评分、看回放）统一抽离至 `UiBridges_MapPreviewActions`，由 `CommonShowMapPanel` 直接复用。
   - 保留 `CommonShowMapPanel.exml` 及自身 `_uiZoomMap` 渲染层不动，确保零 `.exml` 改动和零层级/动画回归风险。
8. **单向依赖、零 TDZ 与测试可复位性**：
   - `LocalSettingsStore` 只依赖 `AuxiliaryTypes_ExternalStore` 与字面量默认值，**绝不反向依赖** `LocalData_Storage`、`Sounds_SoundPlayer`、`Stages_Constants` 或 `Common_Model_CommonModel`。
   - `LocalSettingsStore.reset()`、`LocalSettingsController.resetForTest()`、`MapPreviewHost.resetForTest()`、`MapPreviewBridge.resetForTest()` 完善复位；`AppCore.resetForTest()` 同步复位新增全局状态，确保跨用例无污染。

---

## 2. 总体架构与依赖流图

### 2.1 本地偏好状态与命令收口（M1–M2）

```mermaid
flowchart LR
    ExternalStore["AuxiliaryTypes_ExternalStore"]
    LocalStore["AppSessions_LocalSettingsStore"]
    LocalCtrl["AppSessions_LocalSettingsController"]

    Storage["LocalData_Storage"]
    SoundPlayer["Sounds_SoundPlayer"]
    CommonModel["Common_Model_CommonModel"]
    Notify["Notifications_Dispatcher"]
    AppCore["AppSessions_AppCore"]

    LegacyShell["UiBridges_LegacyUiShell"]
    EgretHost["Stages_EgretHost"]
    LegacyPanels["5 Legacy Panels (Graphic / StageScale / Sound / RwPause / MeAutoAdjust)"]
    FutureReact["Future React UI (useSyncExternalStore)"]

    ExternalStore --> LocalStore
    Storage -->|"passive sync (15 setters)"| LocalStore
    SoundPlayer -->|"passive sync (6 audio setters)"| LocalStore
    AppCore -->|"hydrate & resetForTest"| LocalStore

    LocalCtrl --> Storage
    LocalCtrl --> SoundPlayer
    LocalCtrl --> CommonModel
    LocalCtrl --> Notify
    LocalCtrl -->|"read confirmed stageScale"| LocalStore

    LegacyShell -->|"setStageScaleApplier"| LocalCtrl
    LegacyShell --> EgretHost
    LegacyPanels --> LocalCtrl
    FutureReact -->|"subscribe / getSnapshot"| LocalStore
    FutureReact -->|"commands"| LocalCtrl
```

### 2.2 地图预览全屏宿主与动作抽离（M3–M4）

```mermaid
flowchart LR
    BoardCam["UiBridges_BoardCameraBridge (SafeAreaInsets / resolveSafeAreaInStage)"]
    PreviewBridge["UiBridges_MapPreviewBridge"]
    PreviewHost["Stages_MapPreviewHost (Backdrop + SafeArea + Resize)"]
    ZoomableMap["Ui_Components_UiZoomableMap"]

    AppUiBridge["UiBridges_AppUiBridge (+ showUserInfo)"]
    LegacyAdapter["UiBridges_LegacyUiBridgeAdapter"]
    PreviewActions["UiBridges_MapPreviewActions"]
    ShowMapPanel["Common_View_CommonShowMapPanel (Legacy _uiZoomMap kept)"]
    Thumbnail["VisualAssets_MapThumbnailRenderer (Canvas2D)"]
    FutureReact["Future React UI (Cards + Fullscreen Overlay)"]

    BoardCam -->|"reuse types & math"| PreviewBridge
    BoardCam -->|"resolveSafeAreaInStage"| PreviewHost
    PreviewHost -->|"bindAdapter"| PreviewBridge
    PreviewHost --> ZoomableMap

    AppUiBridge --> PreviewActions
    LegacyAdapter -->|"setHandler showUserInfo"| AppUiBridge
    PreviewActions --> ShowMapPanel
    Thumbnail --> FutureReact
    PreviewBridge --> FutureReact
    PreviewActions --> FutureReact
```

---

## 3. 详细模块设计（M1–M4）

### 3.1 M1：`src/appSessions/LocalSettingsStore.ts` 与被动同步接入

#### 3.1.1 切片定义与默认值

默认值必须以字面量内联，严格对齐 `src/localData/Storage.ts` 的现有 getter 默认值（避免引入 `Stages_Constants` / `Sounds_Constants` 造成 TDZ）：

```ts
export type LocalSettingsAudioSlice = Readonly<{
    isMainMute   : boolean;
    mainVolume   : number;
    isBgmMute    : boolean;
    bgmVolume    : number;
    isEffectMute : boolean;
    effectVolume : number;
}>;

export type LocalSettingsGraphicsSlice = Readonly<{
    showTileAnimation    : boolean;
    showUnitAnimation    : boolean;
    showWeatherAnimation : boolean;
}>;

export type LocalSettingsReplaySlice = Readonly<{
    pauseTime            : number;
    isShowTurnStartPopup : boolean;
}>;

export type LocalSettingsMapEditorSlice = Readonly<{
    showAutoAdjustToggle    : boolean;
    showExportMapCachePopup : boolean;
}>;

export type LocalSettingsDisplaySlice = Readonly<{
    screenOrientation : number;
    stageScale        : number;
}>;

export type LocalSettingsSnapshot = Readonly<{
    audio     : LocalSettingsAudioSlice;
    graphics  : LocalSettingsGraphicsSlice;
    replay    : LocalSettingsReplaySlice;
    mapEditor : LocalSettingsMapEditorSlice;
    display   : LocalSettingsDisplaySlice;
    revision  : number;
}>;

export interface LocalSettingsPatchInput {
    audio?     : Partial<LocalSettingsAudioSlice>;
    graphics?  : Partial<LocalSettingsGraphicsSlice>;
    replay?    : Partial<LocalSettingsReplaySlice>;
    mapEditor? : Partial<LocalSettingsMapEditorSlice>;
    display?   : Partial<LocalSettingsDisplaySlice>;
}
```

初始默认值表（与 `LocalData_Storage` 保持 100% 一致）：

| 切片 | 字段 | 对应 `LocalData_Storage` key | 默认值 |
| --- | --- | --- | --- |
| `audio` | `isMainMute` | `SoundMainMute` | `false` |
| `audio` | `mainVolume` | `SoundMainVolume` | `0.25` |
| `audio` | `isBgmMute` | `SoundBgmMute` | `false` |
| `audio` | `bgmVolume` | `SoundBgmVolume` | `1` |
| `audio` | `isEffectMute` | `SoundEffectMute` | `false` |
| `audio` | `effectVolume` | `SoundEffectVolume` | `1` |
| `graphics` | `showTileAnimation` | `ShowTileAnimation` | `true` |
| `graphics` | `showUnitAnimation` | `ShowUnitAnimation` | `true` |
| `graphics` | `showWeatherAnimation` | `ShowWeatherAnimation` | `true` |
| `replay` | `pauseTime` | `ReplayPauseTime` | `500` |
| `replay` | `isShowTurnStartPopup` | `ShowReplayTurnStartPopup` | `true` |
| `mapEditor` | `showAutoAdjustToggle` | `ShowMapEditorAutoAdjustToggle` | `true` |
| `mapEditor` | `showExportMapCachePopup` | `ShowExportMapCachePopup` | `true` |
| `display` | `screenOrientation` | `ScreenOrientation` | `0` |
| `display` | `stageScale` | `StageScale` | `100` |

**明确排除项**：

| 排除字段 | 原因 | 归属 |
| --- | --- | --- |
| `Language` | 已由独立 Store 管理 | `AppSessions_LangStore` |
| `Account` / `Password` / `RememberPassword` / `SilentLoginToken` | 认证凭据，非 UI 偏好 | `LocalData_Storage` / `AppSessions_AuthUserStore` |
| `MpwOverridingSkinIdArray*` / `RwOverridingSkinIdArray*` | 动态 `warId`/`replayId` 键 | `LocalData_Storage` keyed API |
| `MpwBoardViewTransformId_*` / `RwBoardViewTransformId_*` / `SpwBoardViewTransformId_*` | 动态战局/存档槽键 | `LocalData_Storage` keyed API |
| `AutoTourneyNotification*` | 动态 `tourneyId` 键 | `LocalData_Storage` keyed API |

#### 3.1.2 导出 API 与语义

- `getSnapshot(): LocalSettingsSnapshot`
- `subscribe(listener: StoreListener<LocalSettingsSnapshot>): () => void`
- `updateSlices(patch: LocalSettingsPatchInput): LocalSettingsSnapshot`：对传入的每个切片与 `prev[slice]` 合并后做 `AuxiliaryTypes_ExternalStore.shallowEqual` 校验；所有切片均未变化时直接返回 `prev`（不递增 `revision`、不通知订阅者）；任一切片变化时仅重建变化切片并 `Object.freeze`，未变化切片复用旧引用，`revision + 1`。
- `hydrate(snapshot: Omit<LocalSettingsSnapshot, "revision">): LocalSettingsSnapshot`：等价于全切片 `updateSlices`，供启动期一次性对齐存储状态使用。
- `reset(): LocalSettingsSnapshot`：调用 `_store.reset(true)`。
- 音量辅助归一化：在 `audio` 切片合并时对 `mainVolume` / `bgmVolume` / `effectVolume` 做 `[0, 1]` clamp（非有限数值回落到原值或默认值，避免 `NaN` 污染快照）。

#### 3.1.3 同步接入点

1. **`src/localData/Storage.ts`**：
   - 在上述 15 个全局偏好 setter 内写入存储后，同步调用 `AppSessions_LocalSettingsStore.updateSlices(...)`；
   - 新增 `syncGlobalSettingsToStore(): void`，一次读取全部 15 个 getter 并调用 `AppSessions_LocalSettingsStore.hydrate(...)`；
   - 在 `Storage.init()` 完成（或 `AppCore.bootstrap()` 的 `await LocalData_Storage.init()` 之后、`onStorageReady` 之前）调用 `LocalData_Storage.syncGlobalSettingsToStore()`，保证 `onStorageReady` 内读取的 `stageScale` / `screenOrientation` 已与 Store 对齐。
2. **`src/sounds/SoundPlayer.ts`**：
   - 在 6 个内存控制函数 `setIsMainMute`、`setMainVolume`、`setIsBgmMute`、`setBgmVolume`、`setIsEffectMute`、`setEffectVolume` 中，状态变更时同步调用 `AppSessions_LocalSettingsStore.updateSlices({ audio: ... })`；
   - 在 `init()` 初始化完 `_initMainMute()` / `_initMainVolume()` / `_initBgmMute()` / `_initBgmVolume()` / `_initEffectMute()` / `_initEffectVolume()` 后，确保 `audio` 切片反映最终生效值（含 `isForce = true` 路径）。
3. **`src/appSessions/AppCore.ts`**：
   - `bootstrap()`：在 `Promise.all([LocalData_Storage.init(), LocalData_DeprecatedStorage.init()])` 完成后调用 `LocalData_Storage.syncGlobalSettingsToStore()`；
   - `resetForTest()`：追加调用 `AppSessions_LocalSettingsStore.reset()` 与 `AppSessions_LocalSettingsController.resetForTest()`。

---

### 3.2 M2：`src/appSessions/LocalSettingsController.ts` 与旧面板接入

#### 3.2.1 运行时适配器与可注册回调

为保证 `src/appSessions/LocalSettingsController.ts` **零 `Stages_*`、零 UI 依赖且完全可单测**：

```ts
export interface AudioWriteOptions {
    /** 默认 true；滑块拖动等高频场景传 false，仅更新增益与内存快照。 */
    readonly persist?: boolean;
}

export type StageScaleApplier = (scale: number) => void;

export interface LocalSettingsControllerRuntimeAdapter {
    setShowTileAnimationStore        : (show: boolean) => void;
    setShowUnitAnimationStore        : (show: boolean) => void;
    setShowWeatherAnimationStore     : (show: boolean) => void;
    startTileAnimationTick           : () => void;
    stopTileAnimationTick            : () => void;
    startUnitAnimationTick           : () => void;
    stopUnitAnimationTick            : () => void;
    dispatchWeatherAnimationChanged  : () => void;
    setMainMute                      : (isMute: boolean) => void;
    setMainVolume                    : (volume: number) => void;
    setBgmMute                       : (isMute: boolean) => void;
    setBgmVolume                     : (volume: number) => void;
    setEffectMute                    : (isMute: boolean) => void;
    setEffectVolume                  : (volume: number) => void;
    persistMainMute                  : () => void;
    persistMainVolume                : () => void;
    persistBgmMute                   : () => void;
    persistBgmVolume                 : () => void;
    persistEffectMute                : () => void;
    persistEffectVolume              : () => void;
    setReplayPauseTimeStore          : (pauseTime: number) => void;
    setShowReplayTurnStartPopupStore : (isShow: boolean) => void;
    setShowAutoAdjustToggleStore     : (show: boolean) => void;
    dispatchAutoAdjustToggleChanged  : () => void;
    setShowExportMapCachePopupStore  : (show: boolean) => void;
    setScreenOrientationStore        : (orientation: number) => void;
    applyApkScreenOrientation        : (orientation: number) => void;
    setStageScaleStore               : (scale: number) => void;
    getConfirmedStageScale           : () => number;
}
```

- 暴露 `setStageScaleApplier(applier: StageScaleApplier | null): void`：由 `UiBridges_LegacyUiShell.install()` 注册 `scale => Stages_EgretHost.applyStageScale(scale)`；`uninstallForTest()` 中传 `null` 注销。
- 暴露 `setRuntimeAdapterForTest(adapter: Partial<LocalSettingsControllerRuntimeAdapter> | null): void` 与 `resetForTest(): void`（清理 `_stageScaleApplier` 并恢复默认 adapter）。

#### 3.2.2 统一命令清单

| 分组 | 命令 | 行为与副作用 |
| --- | --- | --- |
| Graphics | `setShowTileAnimation(show: boolean): void` | 写 `LocalData_Storage`（同步 Store）+ `startTileAnimationTick()` / `stopTileAnimationTick()` |
| Graphics | `setShowUnitAnimation(show: boolean): void` | 写 `LocalData_Storage`（同步 Store）+ `startUnitAnimationTick()` / `stopUnitAnimationTick()` |
| Graphics | `setShowWeatherAnimation(show: boolean): void` | 写 `LocalData_Storage`（同步 Store）+ `Notifications_Dispatcher.dispatch("UserSettingsIsShowWeatherAnimationChanged")` |
| Audio | `setMainVolume(volume: number, options?: AudioWriteOptions): void` | 调 `Sounds_SoundPlayer.setMainVolume(volume)`（实时改增益并同步 `audio` 切片）；`options?.persist !== false` 时调 `setMainVolumeToStore()` |
| Audio | `setIsMainMute(isMute: boolean, options?: AudioWriteOptions): void` | 同上，控制主静音 |
| Audio | `setBgmVolume(volume: number, options?: AudioWriteOptions): void` | 同上，控制 BGM 音量 |
| Audio | `setIsBgmMute(isMute: boolean, options?: AudioWriteOptions): void` | 同上，控制 BGM 静音 |
| Audio | `setEffectVolume(volume: number, options?: AudioWriteOptions): void` | 同上，控制音效音量 |
| Audio | `setIsEffectMute(isMute: boolean, options?: AudioWriteOptions): void` | 同上，控制音效静音 |
| Audio | `persistAudioSettings(): void` | 一次性把当前 6 个音频状态落盘（`set*ToStore()`） |
| Display | `setScreenOrientation(orientation: number): boolean` | 调 `LocalData_Storage.setScreenRotation(orientation)`（同步 Store），若存在 `window.TW_APK_INJECT` 则调用 `setScreenOrientation(orientation)`；捕获异常返回 `false` 供 UI 决定是否提示 `A0841` |
| Display | `previewStageScale(scale: number): void` | 仅调用已注册的 `_stageScaleApplier?.(scale)`，**不写 Store、不落盘** |
| Display | `commitStageScale(scale: number): void` | 写 `LocalData_Storage.setStageScale(scale)`（同步 `display.stageScale`）并调用 `_stageScaleApplier?.(scale)` |
| Display | `revertStageScale(): void` | 读取 `AppSessions_LocalSettingsStore.getSnapshot().display.stageScale` 并调用 `_stageScaleApplier?.(confirmedScale)` |
| Replay | `setReplayPauseTime(pauseTime: number): void` | 写 `LocalData_Storage.setReplayPauseTime(pauseTime)`（同步 Store） |
| Replay | `setIsShowReplayTurnStartPopup(isShow: boolean): void` | 写 `LocalData_Storage.setIsShowReplayTurnStartPopup(isShow)`（同步 Store） |
| MapEditor | `setShowMapEditorAutoAdjustToggle(show: boolean): void` | 写 `LocalData_Storage.setShowMapEditorAutoAdjustToggle(show)`（同步 Store）+ `Notifications_Dispatcher.dispatch("MeAutoAdjustToggleVisibilityChanged")` |
| MapEditor | `setShowExportMapCachePopup(show: boolean): void` | 写 `LocalData_Storage.setShowExportMapCachePopup(show)`（同步 Store） |

> **关键细节说明（`setScreenOrientation`）**：参考 [UserGraphicSettingsPanel.ts](../../src/users/views/UserGraphicSettingsPanel.ts#L186-L195)，APK 注入异常时旧代码在 `setScreenRotation` 后立刻 `inject.setScreenOrientation(num)` 并在 `catch` 中弹 `A0841`。建议在控制器内先尝试调用 APK 注入（若注入存在）；注入失败时不覆写持久化值并返回 `false`，若无注入环境则直接持久化并返回 `true`（或沿用现有调用方判空逻辑，只在有注入时才允许修改方向）。

#### 3.2.3 需同步改调的 5 个旧设置面板

1. **`src/users/views/UserGraphicSettingsPanel.ts`**：
   - 动画 3 个开关改调 `setShowUnitAnimation` / `setShowTileAnimation` / `setShowWeatherAnimation`（移除面板内手调 `CommonModel.*Tick` 与 `Notifications_Dispatcher.dispatch`）；
   - 屏幕方向确认回调改调 `setScreenOrientation(num)`，返回 `false` 时弹 `A0841`。
2. **`src/users/views/UserSetStageScalePanel.ts`**：
   - 拖动滑块与默认按钮改调 `previewStageScale(scale)`；
   - 确定按钮改调 `commitStageScale(this._selectedScale ?? Stages_Constants.Scale.MinScale)`；
   - 关闭按钮与点击遮罩取消改调 `revertStageScale()`。
3. **`src/sounds/panels/SettingsPanel.ts`**：
   - **顺带修复现有不一致问题**：当前实现中 `_onTouchMoveGroup*Volume` 每次移动都落盘，而单次点击 `_onTouchedGroup*Volume` 反而没有落盘；
   - 重构后统一为：点击/拖动过程传 `{ persist: false }` 调 `set*Volume(v, { persist: false })`，松手（`ReleaseIn` / `ReleaseOut`）与面板 `_onClosed()` 调 `persistAudioSettings()`（确保包括 BGM 滑块在内的所有路径都能在操作结束时落盘，同时消除拖动高频写盘）；静音切换直接调 `setIs*Mute(!curr)`（默认 `persist: true`）。
4. **`src/replayWar/view/RwPauseTimePanel.ts`**：
   - 改调 `setReplayPauseTime(value)` 与 `setIsShowReplayTurnStartPopup(...)`。
5. **`src/mapEditors/views/MeAutoAdjustPanel.ts`**：
   - 改调 `setShowMapEditorAutoAdjustToggle(...)`（移除面板内手派 `MeAutoAdjustToggleVisibilityChanged`）。

---

### 3.3 M3：`MapPreviewBridge` 与 `MapPreviewHost`（`SafeAreaInsets` + `Backdrop`）

#### 3.3.1 `src/uiBridges/MapPreviewBridge.ts` 扩展

- 直接复用 `UiBridges_BoardCameraBridge` 的 `SafeAreaInsets`、`StagePadding`、`resolveSafeAreaInStage`，禁止重复复制坐标换算逻辑。
- 新增配置与快照字段：

```ts
export interface MapPreviewBackdropOptions {
    /** 默认 true；为 false 时不挂载底层遮罩。 */
    readonly enabled? : boolean;
    /** RGB 十六进制颜色，默认 0x000000。 */
    readonly color?   : number;
    /** 透明度 [0, 1]，默认 0.85。 */
    readonly alpha?   : number;
}

export interface MapPreviewOpenOptions {
    readonly source          : MapPreviewSource;
    readonly transformId?    : Geometries_Constants.BoardViewTransformId;
    /** 旧版 stage 像素内边距；仅在未提供 safeAreaInsets 且 bridge 无激活 insets 时生效。 */
    readonly paddings?       : MapPreviewPaddings;
    /** 可选视口/舞台单位安全区（与 BoardCameraBridge 契约一致）。 */
    readonly safeAreaInsets? : UiBridges_BoardCameraBridge.SafeAreaInsets | null;
    /** 全屏底层遮罩配置；省略时默认开启深色遮罩并拦截透穿点击与滚轮。 */
    readonly backdrop?       : MapPreviewBackdropOptions | null;
}

export interface MapPreviewSnapshot {
    readonly isOpen          : boolean;
    readonly isReady         : boolean;
    readonly transformId     : Geometries_Constants.BoardViewTransformId;
    readonly safeAreaStage   : UiBridges_BoardCameraBridge.StagePadding;
    readonly backdropEnabled : boolean;
    readonly revision        : number;
}
```

- **内边距优先级规则**（单一确定规则）：
  1. `options.safeAreaInsets`（本次打开显式传入，若为 `null` 则不覆盖全局）→
  2. `MapPreviewBridge.getSafeAreaInsets()`（全局设置的安全区，可通过 `setSafeAreaInsets` 动态更新）→
  3. `options.paddings`（旧版 `stage` 像素内边距兜底）→
  4. `{ left: 0, right: 0, top: 0, bottom: 0 }`。
- `MapPreviewBridge` 新增导出函数：
  - `setSafeAreaInsets(insets: SafeAreaInsets | null): void`
  - `getSafeAreaInsets(): SafeAreaInsets | null`
- `MapPreviewAdapter` 新增方法：
  - `applyStagePadding: (padding: StagePadding) => void`
- `_isSnapshotEqual` 同步纳入 `safeAreaStage`（四边相等）与 `backdropEnabled` 比较；`resetForTest()` 同步清空 `_safeAreaInsets`。

#### 3.3.2 `src/stages/MapPreviewHost.ts` 扩展

- 扩展 `MapPreviewHostRuntimeAdapter`（保留完整可测性，默认值走 `Stages_StageManager` / Egret）：

```ts
export interface MapPreviewBackdropHandle {
    readonly displayObject : Ui_Interfaces_IUiComponent.IUiComponent; // 或兼容 addUiChild/removeUiChild 的最小接口
    setSize                : (width: number, height: number) => void;
    setStyle               : (color: number, alpha: number) => void;
    dispose                : () => void;
}
```

  新增 adapter 成员：
  - `getStageSize: () => { width: number; height: number } | null`
  - `getCanvasBoundingClientRect: () => DOMRect | null`
  - `addStageResizeListener: (callback: () => void) => () => void`
  - `createBackdrop: () => MapPreviewBackdropHandle`

- **遮罩默认实现与输入拦截**：
  - 使用 `Ui_Components_UiContainer`（内部绘制 `Egret_Egret.Shape` 矩形填充），`touchEnabled = true`、`touchChildren = false`；
  - 对 `PointerPress` / `PointerReleaseIn` / `PointerReleaseOut` / `PointerTap` / `PointerWheel` 注册空监听并调用 `event.stopPropagation()`，确保遮罩**完整吞掉**发往底层 `Scene` 层（`BoardHost`）的点击与滚轮缩放事件；
  - 若 `options.backdrop?.enabled === false`，则不创建、不挂载遮罩。
  - 若启用遮罩，必须在 `zoomMap` **之前**加入 `Hud1`（保证遮罩垫在 `zoomMap` 之下、但盖在 `Scene` 棋盘之上），并按当前 `stageSize` 设置宽高。
- **`RESIZE` 联动与动态安全区**：
  - 预览打开并挂载后注册 `RESIZE` 监听：
    - 同步更新遮罩宽高为最新 `stageSize`；
    - 若当前生效的是 `viewport` 单位 `SafeAreaInsets`，重新调用 `UiBridges_BoardCameraBridge.resolveSafeAreaInStage(...)` 换算为 stage 像素，更新 `zoomMap.setBoundarySpacings(...)` 与快照 `safeAreaStage` 并广播。
  - 在 `setSafeAreaInsets` 触发的 `applyStagePadding` 中，同步更新 `zoomMap.setBoundarySpacings(...)` 与快照；若已关闭或未挂载则仅更新内部记录待下次打开生效。
- **卸载与竞态清理**：
  - `_unmountCurrentMap()`、`_resetToClosed()`、`uninstall()`、异步加载失败以及 `generation !== _openGeneration` 过期分支，都必须对称移除 `RESIZE` 监听并调用 `backdrop.dispose()` + `hostLayer.removeUiChild(...)`。
  - 注意：`backdrop.dispose()` 须解除自身事件监听并清理 `graphics.clear()`，防止重复开关预览造成内存/监听泄漏。

---

### 3.4 M4：`AppUiBridge.showUserInfo`、`MapPreviewActions` 与 `CommonShowMapPanel` 瘦身

#### 3.4.1 `AppUiBridge` 补齐 `showUserInfo`

- **`src/uiBridges/AppUiBridge.ts`**：
  - `AppUiBridgeHandler` 增加 `showUserInfo: (userId: number) => void`；
  - `_DEFAULT_HANDLER` 增加空实现 `showUserInfo: () => {}`；
  - 导出 `showUserInfo(userId: number): void`。
- **`src/uiBridges/LegacyUiBridgeAdapter.ts`**：
  - 在 `setHandler({...})` 中接入：
    ```ts
    showUserInfo : userId => GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, { userId : userId }),
    ```

#### 3.4.2 新增 `src/uiBridges/MapPreviewActions.ts`

保持零 Egret / 零 `GamePanels_*` / 零 `Ui_*` 依赖（加入 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_EXACT`），提供完整可单测的适配器与无 UI 动作函数：

```ts
export interface MapPreviewMeta {
    readonly title          : string;
    readonly normalMapId    : number | null;
    readonly designerUserId : number | null;
    readonly canPlay        : boolean;
    readonly userRating     : number | null;
}

export interface MapPreviewActionsRuntimeAdapter {
    getNormalMapRawData              : (normalMapId: number) => Promise<MapRawData | null>;
    getServerTimestamp               : () => number;
    getMapRawDataErrorCode           : (mapRawData: MapRawData) => Promise<number>;
    getUserMapRating                 : (normalMapId: number) => number | null;
    reqUserSetMapRating              : (normalMapId: number, rating: number) => void;
    reqMeSubmitNormalMap             : (params: Parameters<typeof MapEditor_Models_MeProxy.reqMeSubmitNormalMap>[0]) => void;
    getMapEditorData                 : (slotIndex: number) => ReturnType<typeof MapEditor_Models_MeModel.getMapEditorData>;
    checkAndCreateSimulation         : (mapRawData: MapRawData) => Promise<void>;
    checkAndCreateMultiFreeWar       : (mapRawData: MapRawData) => Promise<void>;
    gotoRwReplayListPanel            : (openData: ReplayWar_Types.ReplayListOpenData) => void;
    gotoMapEditorWar                 : (params: Parameters<typeof Helpers_GameFlow.gotoMapEditorWar>[0]) => Promise<void>;
    getText                          : (textType: Lang_TextType.TextType) => string;
    getLanguageText                  : (textArray: LanguageText[]) => string | null;
}
```

导出函数：

1. `generateRevisedMapRawData(source: UiBridges_AppUiBridge.ShowMapOptions): Promise<MapRawData | null>`
   - 直接迁移自 `CommonShowMapPanel.ts` L397–L456（`mapInfo` 分支 `clone()`，`warInfo` 分支还原 `MapRawData`）。
2. `buildMapPreviewMeta(source: UiBridges_AppUiBridge.ShowMapOptions, revisedMapRawData: MapRawData | null): Promise<MapPreviewMeta>`
   - 计算标题格式（Campaign `#cId-mId name` / RogueLike `#cId-lId name` / Normal `#id name` / `warInfo` 空标题）、`normalMapId`、`designerUserId`、`canPlay`（走 `Maps_Utils_MapRawData.getErrorCode`）、`userRating`。
3. `openDesignerProfile(designerUserId: number | null): void`
   - 若 `designerUserId != null` 则调 `UiBridges_AppUiBridge.showUserInfo(designerUserId)`。
4. `playPreviewMap(revisedMapRawData: MapRawData | null): Promise<boolean>`
   - 若为空或校验存在错误码则弹 `showToastLang(YouCanNotDoThisRightNow)` 并返回 `false`；否则调 `UiBridges_AppUiBridge.chooseSingleNumber` 提供模拟战（`1`）/ 多人自由战（`2`）选择并返回 `true`。
5. `openMapReplays(normalMapId: number | null): void`
   - 若 `normalMapId == null` 返回；否则走 `UiBridges_AppUiBridge.showConfirm`（`A0952`）确认后调 `gotoRwReplayListPanel`。
6. `ratePreviewMap(normalMapId: number | null): void`
   - 若 `normalMapId == null` 返回；否则走 `UiBridges_AppUiBridge.inputInteger`（范围 `[MinRating, MaxRating]`）确认后调 `reqUserSetMapRating`。
7. `requestEditPreviewMap(revisedMapRawData: MapRawData | null): void`
   - 若为空则弹 `showToastLang(A0871)`；否则克隆后清除 `canMrw` / `campaignMapData` / `rogueLikeMapData`，调 `UiBridges_AppUiBridge.chooseSingleMapEditorSlot` 选槽后调 `reqMeSubmitNormalMap`。
8. `confirmOpenSubmittedEditorSlot(slotIndex: number): void`
   - 处理提交成功后的二次确认（`A0872` 与 `srcNormalMapIdForAddEvent != null` 时的 `R0015` 提示）并跳转 `gotoMapEditorWar`。
9. `setRuntimeAdapterForTest(...)` / `resetForTest()`。

#### 3.4.3 `src/common/view/CommonShowMapPanel.ts` 复用瘦身

- 删除面板内部重复的 `generateRevisedMapRawData` 与 5 个按钮的业务编排逻辑，全部委托给 `UiBridges_MapPreviewActions`；
- 在 `_updateLayoutTopRight` / `_updateBtnReplay` / `_updateBtnRating` / `showMap` 中使用 `buildMapPreviewMeta` 的结果控制显隐和文案；
- `_onNotifyMsgMeSubmitNormalMap` 委托给 `UiBridges_MapPreviewActions.confirmOpenSubmittedEditorSlot(slotIndex)`；
- **严格保留**：`CommonShowMapPanel.exml`、`_uiZoomMap` 实例与布局、`DisplayLayerId.Hud0` 配置、`_showOpenAnimation` / `_showCloseAnimation`、`closePanel`、`rotateBoardClockwise90`。

---

## 4. `src/internal.ts` 导出顺序与 AST 边界守卫

### 4.1 `src/internal.ts` 导出位置约束

基于当前 `src/internal.ts` 的真实行号锚点，新增模块导出位置如下（零 TDZ）：

| 模块 | 插入位置锚点 | 依赖前置保障 |
| --- | --- | --- |
| `AppSessions_LocalSettingsStore` | 紧跟 L33 `AppSessions_AuthUserStore` 之后 | 已在 L29 导出 `AuxiliaryTypes_ExternalStore`；早于 `LocalData_Storage`（L568）与 `Sounds_SoundPlayer`（L766） |
| `UiBridges_MapPreviewActions` | 置于 `Helpers_GameFlow`（L530）、`Maps_Utils_MapRawData`（L633）、`MapEditor_Models_MeModel`（L578）、`MapEditor_Models_MeProxy`（L579）、`NormalMap_Model_NormalMapModel`（L692）、`Users_Model`（L948）、`Users_Proxy`（L949）之后（函数体内引用亦可，安全起见放于 `Users_Proxy` 之后、`AppSessions_LocalSettingsController` 附近，且早于消费者使用阶段） | **注意**：L377 `Common_View_CommonShowMapPanel` 只在方法体内访问 `UiBridges_MapPreviewActions`（无模块顶层求值依赖）；若需保持更直观阅读顺序，也可紧邻 `AppSessions_AppCore`（L529）并确保所有外部依赖均为函数体内引用 |
| `AppSessions_LocalSettingsController` | 置于 `LocalData_Storage`（L568）、`Sounds_SoundPlayer`（L766）、`Common_Model_CommonModel`（L308）、`Notifications_Dispatcher`（L694）均已导出之后（或紧邻 `AppSessions_WarSessionController` / `AppSessions_AppCore`，函数体内引用） | 全模块均为函数体内延迟引用，`_defaultRuntimeAdapter` 若在顶层引用 `LocalData_Storage` / `Sounds_SoundPlayer`，则**必须**导出在 L766 `Sounds_SoundPlayer` 之后 |

> **实施时务必确认**：凡是在模块顶层构造 `_defaultRuntimeAdapter` 对象并直接引用其它命名空间值（而非包在箭头函数 `() => ...` 内）的模块，其导出必须严格晚于所有被直接引用的命名空间；统一推荐在 `_defaultRuntimeAdapter` 内用箭头函数延迟调用（与 `EgretHost`、`BoardHost`、`MapPreviewHost`、`WarSessionController` 现有风格一致），并将 `LocalSettingsController` 导出在 L766 `Sounds_SoundPlayer` 之后、`MapPreviewActions` 导出在 L949 `Users_Proxy` 之后。

### 4.2 AST 边界守卫覆盖（`tests/infra-egret-boundary.test.mjs`）

- `src/appSessions/LocalSettingsStore.ts`：自动落入 `BOUNDARY_PREFIXES`（`'src/appSessions/'`），无需新增白名单；
- `src/appSessions/LocalSettingsController.ts`：自动落入 `BOUNDARY_PREFIXES`（`'src/appSessions/'`），无需新增白名单；
- `src/uiBridges/MapPreviewBridge.ts`：已在 `BOUNDARY_EXACT` 中；
- `src/uiBridges/MapPreviewActions.ts`：**必须新增**到 `BOUNDARY_EXACT` 集合中。

---

## 5. 分里程碑实施与验收清单（M1–M4）

### M1 — `LocalSettingsStore` 纯值不可变切片投影与被动同步

- **改动文件**：
  - 新增 `src/appSessions/LocalSettingsStore.ts`
  - 修改 `src/internal.ts`（导出 `AppSessions_LocalSettingsStore`）
  - 修改 `src/localData/Storage.ts`（15 个 setter 同步 + `syncGlobalSettingsToStore()`）
  - 修改 `src/sounds/SoundPlayer.ts`（6 个音量/静音 setter 同步）
  - 修改 `src/appSessions/AppCore.ts`（`bootstrap()` hydrate + `resetForTest()` 复位）
  - 新增 `tests/local-settings-store.test.mjs`
  - 更新 `tests/app-core-bootstrap.test.mjs`（校验启动 hydrate 与 reset）
- **验收标准**：
  - 5 个切片默认值与 `LocalData_Storage` 100% 一致；
  - 重复写入相同值不递增 `revision`、不触发订阅者；
  - 仅修改 `audio` 时，`graphics` / `replay` / `mapEditor` / `display` 切片保持 `Object.is` 同一引用；
  - `mainVolume` / `bgmVolume` / `effectVolume` 越界与 `NaN` 自动安全归一化；
  - `LocalData_Storage` 与 `Sounds_SoundPlayer` 直接写入能被动同步到 Store。
- **验证命令**：
  - `node --experimental-vm-modules --test tests/local-settings-store.test.mjs tests/app-core-bootstrap.test.mjs`

### M2 — `LocalSettingsController` 命令收口 + 5 个旧设置面板重构

- **改动文件**：
  - 新增 `src/appSessions/LocalSettingsController.ts`
  - 修改 `src/internal.ts`（导出 `AppSessions_LocalSettingsController`）
  - 修改 `src/uiBridges/LegacyUiShell.ts`（`install()` 绑定 `StageScaleApplier`、`uninstallForTest()` 注销）
  - 修改 5 个旧面板：`src/users/views/UserGraphicSettingsPanel.ts`、`src/users/views/UserSetStageScalePanel.ts`、`src/sounds/panels/SettingsPanel.ts`、`src/replayWar/view/RwPauseTimePanel.ts`、`src/mapEditors/views/MeAutoAdjustPanel.ts`
  - 新增 `tests/local-settings-controller.test.mjs`
- **验收标准**：
  - 图形开关正确驱动动画 tick 启停与天气通知；
  - 音频 `{ persist: false }` 仅改增益与内存快照、`{ persist: true }` 或 `persistAudioSettings()` 落盘；
  - `previewStageScale` 不改 Store、`commitStageScale` 写 Store 并应用、`revertStageScale` 回滚至已确认值；
  - `setScreenOrientation` 注入失败时不污染持久化值并返回 `false`；
  - 5 个旧面板均无重复的 tick/通知/持久化编排代码。
- **验证命令**：
  - `node --experimental-vm-modules --test tests/local-settings-controller.test.mjs`

### M3 — `MapPreviewBridge` `SafeAreaInsets` 与 `MapPreviewHost` 全屏底层遮罩

- **改动文件**：
  - 修改 `src/uiBridges/MapPreviewBridge.ts`（`SafeAreaInsets`、`backdrop`、`safeAreaStage`、`backdropEnabled`、`setSafeAreaInsets` / `getSafeAreaInsets`、`applyStagePadding`）
  - 修改 `src/stages/MapPreviewHost.ts`（遮罩挂载/样式/尺寸/事件吞噬/销毁、`RESIZE` 监听重算 `viewport` 安全区、内边距优先级规则）
  - 扩展 `tests/map-preview-host.test.mjs`
- **验收标准**：
  - `safeAreaInsets` 优先级严格符合：显式 `options.safeAreaInsets` > 全局 `MapPreviewBridge.getSafeAreaInsets()` > 旧版 `options.paddings` > 全零；
  - `viewport` 单位 `SafeAreaInsets` 在 `RESIZE` 后自动重算并更新 `zoomMap.setBoundarySpacings` 与快照；
  - 默认开启全屏底层遮罩，且遮罩位于 `zoomMap` 之下、`Hud1` 最底层，点击/滚轮不会透穿；
  - `backdrop: { enabled: false }` 时不挂载遮罩，快照 `backdropEnabled === false`；
  - 关闭/卸载/失败/过期 generation 分支下遮罩与 `RESIZE` 监听 100% 清理。
- **验证命令**：
  - `node --experimental-vm-modules --test tests/map-preview-host.test.mjs tests/board-camera-bridge.test.mjs`

### M4 — `AppUiBridge.showUserInfo`、`MapPreviewActions` 抽离与 `CommonShowMapPanel` 瘦身

- **改动文件**：
  - 修改 `src/uiBridges/AppUiBridge.ts`（新增 `showUserInfo`）
  - 修改 `src/uiBridges/LegacyUiBridgeAdapter.ts`（接入 `showUserInfo`）
  - 新增 `src/uiBridges/MapPreviewActions.ts`
  - 修改 `src/internal.ts`（导出 `UiBridges_MapPreviewActions`）
  - 修改 `src/common/view/CommonShowMapPanel.ts`（复用 `UiBridges_MapPreviewActions`，保留 `_uiZoomMap` 与 `.exml`）
  - 修改 `tests/infra-egret-boundary.test.mjs`（`BOUNDARY_EXACT` 加入 `'src/uiBridges/MapPreviewActions.ts'`）
  - 扩展 `tests/ui-bridges.test.mjs`（覆盖 `showUserInfo`）
  - 新增 `tests/map-preview-actions.test.mjs`
- **验收标准**：
  - `generateRevisedMapRawData` 对 `mapInfo` / `warInfo` 的输出与原逻辑等价；
  - `buildMapPreviewMeta` 正确区分 Normal / Campaign / RogueLike 标题与可游玩/评分信息；
  - 5 项动作与 `confirmOpenSubmittedEditorSlot` 在纯 Node VM 环境下通过 mock adapter 验证；
  - `CommonShowMapPanel.ts` 瘦身完成且无 `.exml` 改动。
- **验证命令**：
  - `node --experimental-vm-modules --test tests/ui-bridges.test.mjs tests/map-preview-actions.test.mjs`

### 全量验收命令（所有里程碑完成后执行）

```powershell
npm run check
node --experimental-vm-modules --test tests/infra-egret-boundary.test.mjs
node --experimental-vm-modules --test tests/egret-modules.test.mjs
node --experimental-vm-modules --test tests/internal-modules.test.mjs
npm test
```

---

## 6. 风险与后续演进衔接

### 6.1 主要风险与缓解

| 风险 | 影响 | 缓解策略 |
| --- | --- | --- |
| `src/internal.ts` 顶层求值 TDZ | `LocalSettingsStore` / `LocalSettingsController` / `MapPreviewActions` 在模块初始化期读取未导出的命名空间导致启动报错 | Store 默认值全部用字面量；控制器与 Actions 的 `_defaultRuntimeAdapter` 全部使用箭头函数延迟引用，并按第 4.1 节锚点导出 |
| `SettingsPanel` 拖动音量中途按 Esc 或意外关闭 | 若拖动期间只传 `{ persist: false }` 而关闭未落盘，下次刷新会丢失最后一次调节 | 在 `SettingsPanel._onClosed()` 与 `ReleaseIn`/`ReleaseOut` 中统一调用 `persistAudioSettings()` |
| `MapPreviewHost` 遮罩误吞 `UiZoomableMap` 手势 | 遮罩若挂在 `zoomMap` 上方或开启 `touchChildren = true` 会阻断地图缩放/拖动 | 遮罩必须**先于** `zoomMap` 加入 `Hud1`（位于底层），且 `touchChildren = false`；单测断言挂载顺序与事件拦截 |
| `MsgMeSubmitNormalMap` 监听作用域 | 未来若多个 UI 同时打开，`confirmOpenSubmittedEditorSlot` 的监听需由发起编辑的视图/会话控制 | `MapPreviewActions` 只提供纯动作函数 `confirmOpenSubmittedEditorSlot(slotIndex)`，不在模块内偷偷挂载全局 `MsgMeSubmitNormalMap` 监听，避免重复弹窗；由 `CommonShowMapPanel` 或未来的 React 全屏预览组件按自身生命周期订阅 |
| `UserGraphicSettingsPanel` 无 APK 注入环境误写方向 | 在 Web 浏览器下调 `setScreenOrientation` 无原生意义 | 保留面板对 `window.TW_APK_INJECT` 的存在性检查；控制器内若 `window.TW_APK_INJECT` 不存在也安全降级不抛异常 |

### 6.2 与后续阶段工作的衔接

- **引入 React 设置页**：直接通过 `useSyncExternalStore(LocalSettingsStore.subscribe, LocalSettingsStore.getSnapshot)` 读取 5 个切片，表单操作直接调用 `LocalSettingsController.*`，零副作用复制。
- **引入 React 地图卡片与全屏预览覆盖层**：
  - 列表/侧栏卡片渲染 `VisualAssets_MapThumbnailRenderer` 生成的 `<img>`；
  - 通过 `PanelOverrideRegistry` 接管 `CommonShowMapPanel`，底层调用 `MapPreviewBridge.open({ source, safeAreaInsets, backdrop })`，顶层渲染透明 Tailwind 控制栏（挂载时同步 `setSafeAreaInsets` 避让顶部/右侧工具栏），按钮直接调用 `MapPreviewActions.*`。
- **阶段 A 剩余项**：继续推进第 1 点（`MessageContainer.requestId` 前后端 RPC）、第 2 点（`WarHudStore` + `WarHudActions`）、第 4 点（拆离 `GamePanels_Dict` 静态耦合）。
