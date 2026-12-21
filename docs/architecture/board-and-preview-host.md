# TinyWars 棋盘宿主化、地图预览双轨与战场状态收口技术规格书

> **文档用途**：本文档为 TinyWars **无 React 前置阶段（Phase 2）**「`BoardHost` 接管战场棋盘与 `WarView` 纯化、`BoardCameraBridge` 双向投影与动态安全区、地图预览双轨方案（静态 2D 缩略图 + 全屏 `MapPreviewHost`）、`WarSessionController` 收口全部旧面板隐藏副作用、`WarHudStore` 不可变同步快照与微任务合批」的唯一权威技术规格与实施蓝图（零 React / Tailwind 依赖）。后续任意开发会话只需结合仓库根目录 `AGENTS.md` 与 `.agents/skills/client-conventions/SKILL.md` 阅读本文档，即可按里程碑 **M1–M5** 无歧义完成实现与验证。
>
> **涉及仓库**：仅限 `TinyWarsClientInVite`（不涉及服务端 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 生成管线或旧 `.exml` 皮肤）。
>
> **范围边界**：
> - **纳入范围**：
>   1. **M1 — `BoardHost` 与 `WarView` 纯化**：新建 `src/stages/BoardHost.ts` 订阅 `AppSessions_SceneStore`，取代 `BwWarPanel` 直接挂载/卸载 `WarView` 并持有 `EgretHost.acquireRenderLease("war-board")`；移除 `src/uiBridges/LegacyScenePanelSync.ts` 中 5 处 `BwWarPanel` 打开调用；`WarView` 支持动态 `safeAreaInsets` 与 `setLegacyPersistentTextVisible(visible)` 开关（Legacy 默认 `true`，未来 React HUD 置 `false`）；
>   2. **M2 — `BoardCameraBridge` 双向投影与动态安全区**：新建零 Egret 门面 `src/uiBridges/BoardCameraBridge.ts`，打通 `GridIndex` / Stage 逻辑坐标与浏览器 Viewport CSS 像素双向投影，支持 `viewport` / `stage` 双单位动态安全区与相机变化订阅；现网 `src/baseWar/view/BwUnitActionsPanel.ts` 的 `_updatePosition()` 立即改走 `BoardCameraBridge`；
>   3. **M3 — 地图预览双轨方案**：
>      - **轨 A（零 Egret 静态缩略图）**：新建 `src/visualAssets/MapThumbnailRenderer.ts`，复用 `VisualAssets_SpriteManifest`、`VisualAssets_TileIconLayers`、`VisualAssets_UnitIconLayers`，通过离屏 Canvas2D 绘制 `MapRawData` 与 `SerialWar` 并内置 LRU 缓存与 `URL.revokeObjectURL` 回收；
>      - **轨 B（全屏交互预览宿主）**：新建零 Egret 门面 `src/uiBridges/MapPreviewBridge.ts` 与 Egret 宿主 `src/stages/MapPreviewHost.ts`，仅提供全屏交互预览模式，独立管理 `UiZoomableMap` 与 `EgretHost.acquireRenderLease("map-preview")`；
>   4. **M4 — `WarSessionController` 隐藏副作用收口**：新建零 Egret 的 `src/appSessions/WarSessionController.ts`（由 `AppCore.bootstrap()` 安装、订阅 `SceneStore` 启停），统一接管全部 5 类旧面板隐藏副作用（`MpwTopPanel` 超时自动踢人、`MeTopPanel` 定时自动保存、`MpwSidePanel`/`SpwSidePanel` 右键取消回 `Idle`、6 个战场面板 + 单人悔棋/重做重复的 CO BGM 自动切换、`RwTopPanel`/`HrwTopPanel` 回放/半程回放键盘快捷键与共享回放控制命令），并同步清理旧面板中的重复监听；
>   5. **M5 — `WarHudStore` 不可变同步快照与微任务合批**：新建零 Egret 的 `src/appSessions/WarHudStore.ts`，按切片结构共享输出同步可得的战场 HUD 快照，通过 `queueMicrotask` 合批广播并在 `getSnapshot()` 时按需同步补算 dirty 切片。
> - **明确不纳入范围**：
>   - 不引入 React / Tailwind 及其 Vite 插件，不改动 `vite.config.ts` 或发布脚本；
>   - 不触碰 Phase 1 内容（`MessageContainer.request_id`、`CachedDataAccessor` 改造、异步用户信息/在线态 Store）；
>   - 不批量迁移 12 个使用 `UiZoomableMap` / `CommonMapView` 的旧地图预览面板；
>   - 不改动 `src/baseWar/view/BwCursorView.ts` 中的画布内键盘快捷键；
>   - 不删除 `BwBackgroundPanel`（也暂不物理删除 `BwWarPanel.ts` 及其 `.exml` 皮肤条目，仅断开 `LegacyScenePanelSync` 挂载入口）；
>   - 轨 B `MapPreviewHost` **不做** DOM 槽位透明挖洞与矩形裁切（仅全屏交互模式）；
>   - `WarHudStore` **不**混入任何异步 `CachedDataAccessor` 用户资料/头像/在线态查询；
>   - 不涉及 `TinyWarsGameServerCs`、`CommonProto.proto`、`TinyWarsExternals` 或 `.exml` 皮肤改动。

---

## 1. 目标与核心不变量（Non-Negotiable Invariants）

以下 8 条核心不变量已通过架构访谈对齐完毕，编码期间必须全程严格遵守：

1. **`BoardHost` 直接接管现网战场挂载，取代 `BwWarPanel`**：
   - `Stages_BoardHost` 直接订阅 `AppSessions_SceneStore`，在进入 5 类战场场景（`MultiPlayerWar`、`SinglePlayerWar`、`ReplayWar`、`HalfwayReplayWar`、`MapEditorWar`）时挂载对应 `WarView` 至 `Stages_StageManager.getLayer(Graphics_Constants.DisplayLayerId.Scene)`，并持有 `Stages_EgretHost.acquireRenderLease("war-board")`。
   - 离开战场场景或切换至另一场 `War` 时，立即卸载旧 `WarView`、清理淡入缓动与递增代次令牌（generation token），释放无用的渲染租约，防止异步 `ensureBoardReady()` 回来时挂载已过期场景。
   - `UiBridges_LegacyScenePanelSync` 移除全部 5 处 `GamePanels_Manager.openPanel(dict.BwWarPanel, ...)` 调用；现网 Legacy 模式直接实机运行 `BoardHost`，保留原 `BwWarPanel` 的 1000ms 淡入动画等价体验。
2. **`WarView` 纯化边界（零 `.exml` 改动、过渡兼容）**：
   - `WarView` 支持外部动态注入 `safeAreaInsets`（支持 `viewport` CSS 像素与 `stage` 逻辑像素两种单位）；未显式设置时自动回退现有 `PADDINGS` 常量（`Default` / `MapEditor` / `Replay`）。
   - `WarView` 过渡期内保留 `_labelPersistentText`，但新增 `setLegacyPersistentTextVisible(visible: boolean)` 开关（Legacy 默认 `true`，未来 React HUD 置 `false`）。
   - 持久文本提取逻辑收口为纯函数 `extractPersistentTextLines(war)`（置于无 `_View_`、零 Egret 的 `src/appSessions/WarHudStore.ts` 中，供 `WarHudStore` 与 `WarView.updatePersistentText()` 共用），避免 `WarHudStore` 反向依赖 `BaseWar_View_WarView` 而触发 AST 守卫报错。
3. **`BoardCameraBridge` 零 Egret 门面与双向坐标投影**：
   - `src/uiBridges/BoardCameraBridge.ts` 保持零 `Egret_*`、零 `Stages_*`、零 `Ui_*`、零 `*_View_*` 依赖，通过运行时适配器接口对接 `Stages_BoardHost` / `WarView`。
   - 纯数学换算严格处理 `StageManager.ScreenAdapter` 导致的 CSS 显示尺寸与逻辑 Stage 尺寸差异（`scaleX = rect.width / stageWidth`、`scaleY = rect.height / stageHeight` 与 `rect.left` / `rect.top` 偏移），提供：
     - `gridToViewportRect(gridIndex)`、`stagePointToViewport(point)`、`viewportPointToStage(clientX, clientY)`、`viewportToGrid(clientX, clientY)`；
     - `setSafeAreaInsets(insets | null)`、`getSafeAreaInsets()`；
     - `focusGrid(gridIndex, mode)`、`zoom(stageX, stageY, isZoomIn)`、`setBoardViewTransform(transformId)` 等命令；
     - `subscribeCameraChanged(listener)`（覆盖拖拽、缩放、旋转/翻转、Stage Resize、安全区变更）。
   - 现网 `BwUnitActionsPanel._updatePosition()` 立即改走 `UiBridges_BoardCameraBridge`，高频实机验证投影与旋转翻转正确性。
4. **地图预览双轨正交设计（静态 2D 缩略图 + 全屏交互宿主）**：
   - **轨 A（零 Egret 静态缩略图）**：`src/visualAssets/MapThumbnailRenderer.ts` 复用已有的 `VisualAssets_SpriteManifest`、`VisualAssets_TileIconLayers`、`VisualAssets_UnitIconLayers`，使用离屏 Canvas2D（优先 `OffscreenCanvas`，回退 `document.createElement("canvas")`，并支持注入测试绘制后端）渲染 `MapRawData` 与 `SerialWar`（含 `showInitialWarData`、`overridingPlayers`、`transformId`、可选网格线、高建筑顶部 `overflowTop = gridHeight` 溢出以及 sea/ground/air 单位按 `(gridY, gridX)` 排序）。内置 LRU 缓存，淘汰或清空时自动调用 `URL.revokeObjectURL`。
   - **轨 B（全屏交互预览宿主）**：`src/uiBridges/MapPreviewBridge.ts`（零 Egret 门面）与 `src/stages/MapPreviewHost.ts`（Egret 宿主）仅实现**全屏交互模式**，不做 DOM 槽位透明挖洞/矩形裁切；独立管理 `UiZoomableMap` 与 `EgretHost.acquireRenderLease("map-preview")`，打开即挂载并申请租约、关闭即清理并释放租约停帧。
5. **`WarSessionController` 收口全部 5 类隐藏副作用（零重复触发）**：
   - 由 `AppSessions_AppCore.bootstrap()` 安装（并在 `AppCore.resetForTest()` 中卸载/复位），订阅 `AppSessions_SceneStore` 随战场/编辑器场景切换自动启停，保持零 Egret、零 UI 宿主依赖。
   - 统一收口以下 5 类副作用：
     1. **多人战超时自动踢人轮询**：监听 `TimeTick`，仅当 `MultiPlayerWar` 活跃、`!war.getIsExecutingAction()` 且 `war.checkIsBoot()` 时调用 `MultiPlayerWar_Model_MpwProxy.reqMpwCommonHandleBoot(warId)`；
     2. **地图编辑器定时自动保存**：监听 `TimeTick`，按 `Users_Model.getSelfMapEditorAutoSaveTime()` 触发 `MapEditor_Models_MeProxy.reqMeSubmitNormalMap(...)`（保留 reviewing 状态/slot 检查与校验错误提示 `UiBridges_AppUiBridge.showToast(...)`）；
     3. **右键取消 `ActionPlanner` 回 `Idle`**：监听 `MouseRightButtonClicked`（默认 priority `0`，保留 `CommonConfirmPanel` priority `10` 拦截语义），在 `MultiPlayerWar` / `SinglePlayerWar` 且 `!war.getIsExecutingAction() && !planner.checkIsStateRequesting()` 时切换至 `Idle`；
     4. **CO BGM 自动切换**：监听 `BwPlayerIndexInTurnChanged`、`BwCoUsingSkillTypeChanged`、`SpwRetractStateLoaded`，统一调用 `Sounds_SoundPlayer.playCoBgmWithWar(...)`（覆盖原 `MpwTopPanel`、`MpwSidePanel`、`SpwTopPanel`、`SpwSidePanel`、`RwTopPanel`、`HrwTopPanel` 共 6 个面板及单人悔棋/重做中的重复调用）；
     5. **回放/半程回放键盘快捷键与共享回放命令**：注册 `Keyboard_KbManager` 监听（`priority: 1`，键位：`Num3` / `Alt+Num3`、`Num2` / `Alt+Num2`、`Num1` / `Alt+Num1`、`Whitespace` / `Shift+Whitespace`），并导出共享回放控制命令（`rewindBegin`、`rewindTurn`、`rewindAction`、`forwardAction`、`forwardTurn`、`forwardEnd`、`play`、`pause`、`togglePlayPause`、`playSingleAction`）；`forwardEnd` 阻塞提示改走 `UiBridges_AppUiBridge.openBlock` / `closeBlock` 且以 `try/finally` 确保异常必关。
   - 同步移除上述 7 个旧面板（`MpwTopPanel`、`MpwSidePanel`、`SpwTopPanel`、`SpwSidePanel`、`RwTopPanel`、`HrwTopPanel`、`MeTopPanel`）中的对应重复逻辑；`RwTopPanel` / `HrwTopPanel` 的按钮点击改为直接委托 `WarSessionController` 的共享回放命令。
6. **`WarHudStore` 单一不可变同步快照与微任务合批**：
   - `src/appSessions/WarHudStore.ts` 按切片（`meta`、`turn`、`players`、`weather`、`cursor`、`actionPlanner`、`persistentText`、`replay`、`mapEditor`）维护不可变冻结对象，未变更切片复用原引用（结构共享）。
   - 仅投影同步可得的战场状态，绝不混入异步 `CachedDataAccessor` 用户资料/头像/在线态查询。
   - 同一同步调用栈内的多次 `Bw*Changed` / `ActionPlannerStateSet` 通知标记 dirty 切片并调度单个 `queueMicrotask` 合批发布 1 次；调用 `getSnapshot()` 时若存在未 flush 的 dirty 切片，**必须**同步按需补算以保证永不返回陈旧数据。
7. **物理分层与 AST 守卫永久锁定**：
   - 沿用现有职责目录与 `tests/infra-egret-boundary.test.mjs`：
     - `src/stages/BoardHost.ts`、`src/stages/MapPreviewHost.ts`（Egret 宿主层，与 `EgretHost.ts`、`StageManager.ts` 同级）；
     - `src/uiBridges/BoardCameraBridge.ts`、`src/uiBridges/MapPreviewBridge.ts`（零 Egret 门面，显式加入 `EXPLICIT_GUARDED_FILES`）；
     - `src/visualAssets/MapThumbnailRenderer.ts`（零 Egret，自动落入 `GUARDED_PREFIXES: "src/visualAssets/"`）；
     - `src/appSessions/WarSessionController.ts`、`src/appSessions/WarHudStore.ts`（零 Egret，自动落入 `GUARDED_PREFIXES: "src/appSessions/"`）。
8. **模块规范与零 TDZ**：
   - 所有新增 TS 文件通过 `src/internal.ts` 以 PascalCase 下划线命名空间导出，顺序满足零 TDZ（由 `tests/internal-modules.test.mjs` 强制校验）；
   - 严格遵守 `eslint.config.ts`、`tests/imports.test.mjs`（无 `import * as`、无冗余类型别名）与 `tests/infra-egret-boundary.test.mjs`。

---

## 2. 总体架构与数据/事件流图

### 2.1 模块依赖与边界分层

```mermaid
flowchart LR
    subgraph HeadlessCore["Headless 核心域 (零 Egret_* / 零 UI / 零 *_View_*)"]
        SceneStore["AppSessions_SceneStore"]
        AppCore["AppSessions_AppCore"]
        WarSession["AppSessions_WarSessionController\n(Boot/自动保存/右键Idle/BGM/回放快捷键)"]
        WarHudStore["AppSessions_WarHudStore\n(分切片冻结快照 + 微任务合批)"]
        CameraBridge["UiBridges_BoardCameraBridge\n(坐标纯数学 + 安全区 + 相机订阅)"]
        PreviewBridge["UiBridges_MapPreviewBridge\n(全屏预览门面)"]
        ThumbRenderer["VisualAssets_MapThumbnailRenderer\n(Canvas2D 离线缩略图 + LRU)"]
        AppBridge["UiBridges_AppUiBridge\n(Toast / openBlock / closeBlock)"]
    end

    subgraph EgretHostDomain["Egret 渲染宿主域 (src/stages/)"]
        EgretHost["Stages_EgretHost\n(acquireRenderLease)"]
        BoardHost["Stages_BoardHost\n(直接挂载 WarView)"]
        PreviewHost["Stages_MapPreviewHost\n(全屏 UiZoomableMap)"]
        WarView["BaseWar_View_WarView\n(safeAreaInsets + 持久文本开关)"]
        StageMgr["Stages_StageManager\n(Scene 层 + ScreenAdapter + DOMRect)"]
    end

    subgraph LegacyConsumers["Legacy 消费方与已清理旧面板"]
        LegacySync["UiBridges_LegacyScenePanelSync\n(移除 5 处 BwWarPanel)"]
        UnitActions["BaseWar_View_BwUnitActionsPanel\n(改走 BoardCameraBridge)"]
        CleanedPanels["7 个旧战场/编辑器面板\n(Mpw/Spw/Rw/Hrw/Me 移除重复副作用)"]
    end

    subgraph FutureReact["未来 React + Tailwind 壳"]
        ReactHud["React War HUD\n(WarHudStore + BoardCameraBridge)"]
        ReactCards["React 列表/房间卡片\n(img + MapThumbnailRenderer)"]
        ReactPreview["React 全屏看图弹窗触发\n(MapPreviewBridge)"]
    end

    AppCore -->|"install"| WarSession
    SceneStore --> WarSession
    SceneStore --> WarHudStore
    SceneStore --> BoardHost
    SceneStore --> LegacySync

    WarSession --> AppBridge
    WarSession -->|"共享回放命令"| CleanedPanels

    BoardHost -->|"acquireRenderLease('war-board')"| EgretHost
    BoardHost --> WarView
    BoardHost --> StageMgr
    BoardHost -->|"bindAdapter"| CameraBridge
    WarView -->|"复用 extractPersistentTextLines"| WarHudStore
    UnitActions --> CameraBridge

    PreviewHost -->|"acquireRenderLease('map-preview')"| EgretHost
    PreviewHost --> StageMgr
    PreviewHost -->|"bindAdapter"| PreviewBridge

    ReactHud -.subscribe.-> WarHudStore
    ReactHud -.project/safeArea.-> CameraBridge
    ReactCards -.render.-> ThumbRenderer
    ReactPreview -.open/close.-> PreviewBridge
```

### 2.2 战场生命周期、相机投影与全屏预览租约时序

```mermaid
sequenceDiagram
    participant SS as SceneStore
    participant BH as Stages_BoardHost
    participant EH as Stages_EgretHost
    participant WSC as WarSessionController
    participant WHS as WarHudStore
    participant CB as BoardCameraBridge
    participant UA as BwUnitActionsPanel / 未来 React HUD

    Note over SS,UA: 阶段 A：进入战场场景
    SS->>BH: setScene(MultiPlayerWar, war)
    SS->>WSC: 激活对应模式监听(Boot/右键/BGM)
    SS->>WHS: 绑定当前 war 并计算初始全切片快照
    BH->>EH: acquireRenderLease("war-board") & ensureBoardReady()
    BH->>BH: 代次校验通过 -> 挂载 warView 至 Scene 层 + 淡入
    BH->>CB: 通知相机适配器就绪 & 触发 cameraChanged

    Note over SS,UA: 阶段 B：一次动作引发多次通知 + 菜单投影
    WHS->>WHS: 收到 BwPlayerFundChanged / BwCursorGridIndexChanged / ActionPlannerStateSet
    WHS->>WHS: 标记对应 dirty 切片 -> 调度单个 queueMicrotask
    WHS->>UA: 合并发布 1 次快照(未变切片复用引用)
    UA->>CB: gridToViewportRect(destination) / stagePointToViewport(pt)
    CB-->>UA: 返回 CSS 视口坐标(含 ScreenAdapter 缩放与 DOMRect 偏移)

    Note over SS,UA: 阶段 C：打开/关闭全屏交互地图预览
    UA->>EH: MapPreviewBridge.open(options) -> MapPreviewHost 申请 lease("map-preview")
    UA->>EH: MapPreviewBridge.close() -> 清空地图、移除容器、释放 lease("map-preview")

    Note over SS,UA: 阶段 D：离开战场场景
    SS->>BH: setScene(Lobby)
    BH->>EH: 递增代次、卸载 WarView、释放 lease("war-board")
    WSC->>WSC: 卸载战场专属监听
    WHS->>WHS: 清空 war 引用，发布空快照
```

---

## 3. 逐模块详细设计契约

### 3.1 `src/stages/BoardHost.ts`（新建）与 `src/baseWar/view/WarView.ts`、`src/uiBridges/LegacyScenePanelSync.ts`

#### 3.1.1 `src/baseWar/view/WarView.ts`（最小侵入纯化）

1. **动态安全区（`safeAreaInsets`）**：
   - 新增类型（复用或与 `BoardCameraBridge.SafeAreaInsets` 字段完全对齐，注意避免反向耦合）：
     ```ts
     export interface WarViewPadding {
         readonly left   : number;
         readonly right  : number;
         readonly top    : number;
         readonly bottom : number;
     }
     ```
   - 新增私有字段 `_customStagePadding: WarViewPadding | null = null;` 与公开方法：
     - `setSafeAreaPadding(padding: WarViewPadding | null): void`：设为 `null` 时回退 `getPadding(war)`（既有 `PADDINGS`）；非空时 clamp 为非负有限数，立即调用 `this._fieldContainer.setBoundarySpacings(left, right, top, bottom)` 并广播 `Notifications_Dispatcher.dispatch("BwBoardCameraChanged", { war : this._war })`（若引入新通知名则同步更新 `src/notifications/Mapping.ts`；也可直接由 `BoardCameraBridge` 的订阅列表统一派发，**推荐**由 `BoardHost` / `BoardCameraBridge` 订阅现有 `ZoomableContentsMoved`、`BwBoardViewTransformChanged`、`Stage.RESIZE` 与 `setSafeAreaInsets` 内部通知，不新增全局 `Notifications_Mapping` 噪音）。
     - `getEffectivePadding(): WarViewPadding`：返回当前生效的 `stage` 像素边距。
     - `getFocusCentralPadding(): number`：返回聚焦中央区域时使用的边距（默认保留 `CENTRAL_PADDING = 120`；存在自定义安全区时聚焦计算改用 `effectivePadding` 约束可视图区）。
2. **持久文本开关**：
   - 新增私有字段 `_isLegacyPersistentTextVisible = true;` 与公开方法：
     - `setLegacyPersistentTextVisible(visible: boolean): void`：更新开关并同步 `this._labelPersistentText.setIsVisible(visible && hasText)`。
   - `updatePersistentText()` 改为调用 `AppSessions_WarHudStore.extractPersistentTextLines(war)` 拼接 `"\n"`（运行时惰性调用，零 TDZ）；当 `_isLegacyPersistentTextVisible === false` 时保持 `_labelPersistentText` 隐藏。
3. **相机变更回调钩子（供 `BoardHost` / `BoardCameraBridge` 监听）**：
   - 在 `init(war)`、`setBoardViewTransformId(...)`、`setSafeAreaPadding(...)`、`zoomField(...)` 之后调用可选回调或由 `BoardHost` 订阅现有通知（`ZoomableContentsMoved`、`BwBoardViewTransformChanged`）与 `Stage.RESIZE` 汇总触发，确保 `UiZoomableComponent` 缩放（只改 `scaleX`/`scaleY` 但不改 `x`/`y`）也能被感知：
     - 若 `UiZoomableComponent.setContentScale` 变更了缩放比且未触发 `ZoomableContentsMoved`，需要在 `WarView` 中提供 `getCameraState()`（含 `contentX`、`contentY`、`contentScale`、`transformId`、`gridWidth`、`gridHeight`、`stageWidth`、`stageHeight`）供桥接层做值比较并派发变更。
4. **聚焦方法与安全区联动**：
   - `tweenGridToCentralArea(gridIndex)` 与 `moveGridToCenter(gridIndex)` 改为基于**有效安全区矩形**（`left..stageWidth-right`、`top..stageHeight-bottom`）计算中心点与夹紧范围；当未设置自定义安全区时，保持与现网兼容的行为。
5. **淡入动画支持**：
   - 由 `BoardHost` 在挂载 `WarView` 时执行 `customAlpha: 0 -> 1`（`1000ms`），离开或替换时先 `Tween_Executor.Executor.removeTweens(warView)` 防止旧动画残留。

#### 3.1.2 `src/stages/BoardHost.ts`（新建，Egret 宿主）

- **职责**：订阅 `AppSessions_SceneStore`，负责战场 `WarView` 的挂载、切换、淡入、卸载以及 `EgretHost` 渲染租约管理；同时注册 `UiBridges_BoardCameraBridge` 的运行时适配器。
- **导出 API**：
  ```ts
  export interface BoardHostRuntimeAdapter {
      ensureBoardReady             : () => Promise<unknown>;
      acquireRenderLease           : (owner: string) => () => void;
      getSceneLayer                : () => Ui_Interfaces_IUiLayer.IUiLayer | null;
      getStageSize                 : () => { width: number; height: number } | null;
      getCanvasBoundingClientRect  : () => DOMRect | null;
      addStageResizeListener       : (callback: () => void) => () => void;
      addZoomableMovedListener     : (callback: () => void) => () => void;
      addTransformChangedListener  : (callback: () => void) => () => void;
      animateFadeIn                : (view: BaseWar_View_WarView.WarView) => void;
      cancelFadeIn                 : (view: BaseWar_View_WarView.WarView) => void;
  }

  export function install(): () => void;
  export function getMountedWar(): BaseWar_Model_War.War | null;
  export function getMountedWarView(): BaseWar_View_WarView.WarView | null;
  export function setLegacyPersistentTextVisible(visible: boolean): void;
  export function setRuntimeAdapterForTest(adapter: Partial<BoardHostRuntimeAdapter> | null): void;
  export function resetForTest(): void;
  ```
- **关键行为契约**：
  - `install()` **幂等**，返回幂等卸载函数；首次安装时向 `UiBridges_BoardCameraBridge` 绑定运行时适配器，并立即处理当前 `AppSessions_SceneStore.getCurrentScene()`（支持先 `setScene` 后 `install`）。
  - 仅在 `scene.type` 属于 `"MultiPlayerWar" | "SinglePlayerWar" | "ReplayWar" | "HalfwayReplayWar" | "MapEditorWar"` 时提取 `scene.war`，其余场景视为 `null`。
  - **代次防竞态**：维护递增 `_mountGeneration`。每次目标 `war` 变化：
    1. 若新 `war === _mountedWar`，直接跳过（不重建、不闪屏）；
    2. 立即卸载旧 `_mountedWarView`（`cancelFadeIn` + 从 `Scene` 层移除）并置 `_mountedWar = null`、`_mountedWarView = null`；
    3. 若新 `war == null`，释放 `war-board` 渲染租约并通知 `BoardCameraBridge.notifyCameraChanged()`；
    4. 若新 `war != null`，申请 `war-board` 渲染租约（若未持有），`await ensureBoardReady()`；若期间 `_mountGeneration` 已变化则立即丢弃并确保无残留租约；否则校验 `warView = war.getView()` 存在后挂载到 `Scene` 层、同步 `_isLegacyPersistentTextVisible` 与当前 `BoardCameraBridge` 的安全区、触发 `animateFadeIn(warView)`、通知 `BoardCameraBridge.notifyCameraChanged()`。
  - **淡入层顺序**：`BwBackgroundPanel` 位于 `DisplayLayerId.Bottom`，`WarView` 挂载于 `DisplayLayerId.Scene`，所有 HUD 位于 `Hud0`–`Hud3`，与旧 `BwWarPanel` 层级完全一致。
  - `src/internal.ts` 导出位置：置于 `BaseWar_View_WarView`（约第 1086 行）之后：
    ```ts
    export * as Stages_BoardHost from "./stages/BoardHost.ts";
    ```

#### 3.1.3 `src/uiBridges/LegacyScenePanelSync.ts` 与 `src/uiBridges/LegacyUiShell.ts`

- **`LegacyScenePanelSync.ts`**：移除 5 处 `GamePanels_Manager.openPanel(dict.BwWarPanel, { war : war });`（`MultiPlayerWar`、`SinglePlayerWar`、`ReplayWar`、`HalfwayReplayWar`、`MapEditorWar`），保留 `BwBackgroundPanel`、`*TopPanel`、`*SidePanel`、`ActionPlannerPanel`、`BwTileBriefPanel`、`BwUnitBriefPanel`、`BroadcastPanel` 的原有打开顺序。
- **`LegacyUiShell.ts`**：在 `install()` 中调用 `Stages_BoardHost.install()` 并记录卸载函数，在 `uninstallForTest()` 中一并卸载。
- **`BwWarPanel.ts` / `GamePanels_Dict`**：本次保留源码与字典条目不物理删除，仅在注释中标明已由 `Stages_BoardHost` 接管，避免不必要的全量生成或测试震荡。

---

### 3.2 `src/uiBridges/BoardCameraBridge.ts`（新建，零 Egret）与 `src/baseWar/view/BwUnitActionsPanel.ts`

#### 3.2.1 `src/uiBridges/BoardCameraBridge.ts`

- **物理约束**：加入 `tests/infra-egret-boundary.test.mjs` 的 `EXPLICIT_GUARDED_FILES`，零 `Egret_*`、零 `Stages_*`、零 `Ui_*`、零 `*_View_*`、零 `ResManager`、零 `GamePanels_*`。
- **导出类型与 API**：
  ```ts
  export type SafeAreaUnit = "viewport" | "stage";

  export interface SafeAreaInsets {
      readonly left   : number;
      readonly right  : number;
      readonly top    : number;
      readonly bottom : number;
      readonly unit   : SafeAreaUnit;
  }

  export interface Point2D {
      readonly x : number;
      readonly y : number;
  }

  export interface Rect2D {
      readonly x      : number;
      readonly y      : number;
      readonly width  : number;
      readonly height : number;
  }

  export interface BoardCameraSnapshot {
      readonly isReady      : boolean;
      readonly stageWidth   : number;
      readonly stageHeight  : number;
      readonly contentScale : number;
      readonly contentX     : number;
      readonly contentY     : number;
      readonly transformId  : Geometries_Constants.BoardViewTransformId;
      readonly safeAreaStage : Readonly<{ left: number; right: number; top: number; bottom: number }>;
  }

  export interface BoardCameraAdapter {
      isReady                  : () => boolean;
      getStageSize             : () => { width: number; height: number } | null;
      getCanvasRect            : () => { left: number; top: number; width: number; height: number } | null;
      getGridSize              : () => { width: number; height: number };
      getMapSize               : () => AuxiliaryTypes_MapSize.MapSize | null;
      getBoardViewTransformId  : () => Geometries_Constants.BoardViewTransformId;
      getContentTransform      : () => { x: number; y: number; scale: number } | null;
      localToStagePoint        : (localPoint: Point2D) => Point2D | null;
      stageToLocalPoint        : (stagePoint: Point2D) => Point2D | null;
      applyStagePadding        : (padding: { left: number; right: number; top: number; bottom: number } | null) => void;
      focusGrid                : (gridIndex: AuxiliaryTypes_GridIndex.GridIndex, mode: "center" | "centralArea") => void;
      zoomAtStagePoint         : (stageX: number, stageY: number, isZoomIn: boolean) => void;
      setBoardViewTransform    : (transformId: Geometries_Constants.BoardViewTransformId) => boolean;
      rotateClockwise90        : () => boolean;
      rotateCounterClockwise90 : () => boolean;
      flipHorizontal           : () => boolean;
      flipVertical             : () => boolean;
      resetBoardViewTransform  : () => boolean;
  }

  export type CameraChangedListener = (snapshot: BoardCameraSnapshot) => void;

  export function bindAdapter(adapter: BoardCameraAdapter | null): void;
  export function notifyCameraChanged(): void;
  export function getCameraSnapshot(): BoardCameraSnapshot;
  export function subscribeCameraChanged(listener: CameraChangedListener): () => void;

  export function setSafeAreaInsets(insets: SafeAreaInsets | null): void;
  export function getSafeAreaInsets(): SafeAreaInsets | null;
  export function resolveSafeAreaInStage(
      insets      : SafeAreaInsets | null,
      stageSize   : { width: number; height: number },
      canvasRect  : { width: number; height: number },
  ): { left: number; right: number; top: number; bottom: number } | null;

  export function stagePointToViewport(point: Point2D): Point2D | null;
  export function viewportPointToStage(clientX: number, clientY: number): Point2D | null;
  export function gridToStageRect(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): Rect2D | null;
  export function gridToViewportRect(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): Rect2D | null;
  export function viewportToGrid(clientX: number, clientY: number): AuxiliaryTypes_GridIndex.GridIndex | null;

  export function focusGrid(gridIndex: AuxiliaryTypes_GridIndex.GridIndex, mode?: "center" | "centralArea"): void;
  export function zoomAtStagePoint(stageX: number, stageY: number, isZoomIn: boolean): void;
  export function setBoardViewTransform(transformId: Geometries_Constants.BoardViewTransformId): boolean;
  export function rotateClockwise90(): boolean;
  export function rotateCounterClockwise90(): boolean;
  export function flipHorizontal(): boolean;
  export function flipVertical(): boolean;
  export function resetBoardViewTransform(): boolean;
  export function resetForTest(): void;
  ```
- **核心纯数学契约**：
  - `stagePointToViewport(pt)`：
    - 读取 `stageSize` 与 `canvasRect`；任一缺失或 `stageWidth <= 0 || stageHeight <= 0 || rect.width <= 0 || rect.height <= 0` 时返回 `null`；
    - `x = rect.left + pt.x * (rect.width / stageSize.width)`；
    - `y = rect.top + pt.y * (rect.height / stageSize.height)`。
  - `viewportPointToStage(clientX, clientY)`：
    - `x = (clientX - rect.left) * (stageSize.width / rect.width)`；
    - `y = (clientY - rect.top) * (stageSize.height / rect.height)`。
  - `resolveSafeAreaInStage(insets, stageSize, canvasRect)`：
    - `unit === "stage"` 时直接原样 clamp `>= 0`；
    - `unit === "viewport"` 时按 `scaleX = stageSize.width / canvasRect.width`、`scaleY = stageSize.height / canvasRect.height` 换算为逻辑像素（`Math.max(0, ...)`）；
    - 当 `Stage.RESIZE` 发生且 `_safeAreaInsets?.unit === "viewport"` 时，`Stages_BoardHost` 触发重新调用 `applyStagePadding(...)`，保持 DOM 安全区随屏幕变化实时对齐。
  - `gridToStageRect(gridIndex)`：
    - 先用 `Geometries_Utils_BoardViewTransform.getVisualGridIndex(gridIndex, mapSize, transformId)` 得到视觉格坐标 `(vx, vy)`；
    - 对 `(vx * gw, vy * gh)` 与 `((vx + 1) * gw, (vy + 1) * gh)` 分别调用 `localToStagePoint`，取 `minX/minY/maxX/maxY` 生成矩形（保证旋转/翻转 90°/180°/270° 后 `width`/`height` 恒为正）。
  - `viewportToGrid(clientX, clientY)`：
    - `viewportPointToStage` -> `stageToLocalPoint` -> `Math.floor(local.x / gw), Math.floor(local.y / gh)` -> 若超出 `visualMapSize` 返回 `null` -> `Geometries_Utils_BoardViewTransform.getLogicalGridIndex(...)` 返回逻辑坐标。
  - `notifyCameraChanged()`：生成新快照，与上次快照做数值等价比较（变化或首次就绪才递增广播），遍历 `Array.from(_listeners)` 并二次检查 `_listeners.has(listener)`。
- **`src/internal.ts` 导出位置**：置于 `UiBridges_PanelOverrideRegistry`（约第 42 行）之后：
  ```ts
  export * as UiBridges_BoardCameraBridge from "./uiBridges/BoardCameraBridge.ts";
  ```

#### 3.2.2 `src/baseWar/view/BwUnitActionsPanel.ts`

- 将 `_updatePosition()` 中的直接 `container.getContentsContainerLocalToGlobal(...)` 计算替换为：
  ```ts
  const gridRect = UiBridges_BoardCameraBridge.gridToStageRect(openData.destination);
  const point    = gridRect != null
      ? { x : gridRect.x + gridRect.width, y : gridRect.y + gridRect.height }
      : null;
  ```
  当 `gridRect == null`（例如适配器尚未挂载）时安全 return。
- 保留既有 `Math.max(0, Math.min(point.x, stage.stageWidth - 140))` 等边界夹紧与 `groupHelp` 避让逻辑，现网体验 100% 等价。

---

### 3.3 `src/visualAssets/MapThumbnailRenderer.ts`（新建，轨 A，零 Egret）

- **物理约束**：位于 `src/visualAssets/`，自动受 `GUARDED_PREFIXES` 永久保护（零 Egret、零 UI、零 `*_View_*`）。
- **核心能力**：
  - 支持渲染两种输入：`MapRawData` 与 `SerialWar`（含 `showInitialWarData`、`overridingPlayers`、`transformId`）；
  - 复用 `VisualAssets_SpriteManifest`（`preloadSpriteKeys` / `getLoadedSprite`）、`VisualAssets_TileIconLayers.buildTileIconComposite`、`VisualAssets_UnitIconLayers.buildUnitIconComposite`；
  - 图层绘制顺序严格对齐 `CommonMapView.ts`：
    1. 背景填充（可选，默认透明或深色底）；
    2. Tile `base` 层；
    3. Tile `decoration` 层；
    4. 可选网格线（`showGridBorder`）；
    5. Tile `object` 层（**按视觉 `(gridY, gridX)` 升序绘制**，并保留画布顶部 `overflowTop = gridHeight` 的额外安全留白防止高建筑被裁切）；
    6. Unit 层：按 `Units_Constants.DisplayLayerId` 分 `Sea` -> `Ground` -> `Air` 三层，每层内部按视觉 `(gridY, gridX)` 升序绘制（支持 `scaleX = -1` 镜像翻转与 `alpha`）；
  - **等比缩放与输出**：支持指定 `maxWidth` / `maxHeight` 或 `scale`（默认像素清晰关闭 smoothing 或按需设置），返回 `{ key, url, width, height, dispose }`。
- **导出 API**：
  ```ts
  export interface MapThumbnailOptions {
      readonly version?        : Graphics_Constants.TextureVersionId;
      readonly resolutionId?   : Graphics_Constants.TextureResolutionId;
      readonly transformId?    : Geometries_Constants.BoardViewTransformId;
      readonly maxWidth?       : number;
      readonly maxHeight?      : number;
      readonly showGridBorder? : boolean;
      readonly showUnits?      : boolean;
      readonly backgroundHex?  : string | null;
      readonly cacheKey?       : string;
  }

  export interface MapThumbnailResult {
      readonly key    : string;
      readonly url    : string;
      readonly width  : number;
      readonly height : number;
  }

  export interface ThumbnailCanvas2DContext {
      fillStyle             : string | CanvasGradient | CanvasPattern;
      strokeStyle           : string | CanvasGradient | CanvasPattern;
      globalAlpha           : number;
      lineWidth             : number;
      imageSmoothingEnabled : boolean;
      save                  : () => void;
      restore               : () => void;
      translate             : (x: number, y: number) => void;
      scale                 : (x: number, y: number) => void;
      fillRect              : (x: number, y: number, w: number, h: number) => void;
      beginPath             : () => void;
      moveTo                : (x: number, y: number) => void;
      lineTo                : (x: number, y: number) => void;
      stroke                : () => void;
      drawImage             : (
          image : unknown,
          sx    : number,
          sy    : number,
          sw    : number,
          sh    : number,
          dx    : number,
          dy    : number,
          dw    : number,
          dh    : number,
      ) => void;
  }

  export interface ThumbnailRenderBackend {
      createCanvas   : (width: number, height: number) => {
          width         : number;
          height        : number;
          getContext    : (type: "2d") => ThumbnailCanvas2DContext | null;
          convertToBlob?: (options?: { type?: string }) => Promise<Blob>;
          toBlob?       : (callback: (blob: Blob | null) => void, type?: string) => void;
      };
      loadImage      : (url: string) => Promise<{ width: number; height: number } | null>;
      createUrl      : (blob: Blob) => string;
      revokeUrl      : (url: string) => void;
  }

  export function renderMapRawDataThumbnail(
      mapRawData        : MapRawData,
      gameConfig        : GameConfigs_GameConfig.GameConfig,
      overridingPlayers?: AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
      options?          : MapThumbnailOptions,
  ): Promise<MapThumbnailResult | null>;

  export function renderWarDataThumbnail(
      warData           : SerialWar,
      showInitialWarData: boolean,
      overridingPlayers?: AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
      options?          : MapThumbnailOptions,
  ): Promise<MapThumbnailResult | null>;

  export function clearCache(): void;
  export function setMaxCacheEntries(maxEntries: number): void;
  export function getCacheStats(): { readonly size: number; readonly maxEntries: number };
  export function setBackendForTest(backend: ThumbnailRenderBackend | null): void;
  export function resetForTest(): void;
  ```
- **缓存与并发去重契约**：
  - 默认 LRU 上限 `maxEntries = 128`；
  - 若调用方传入 `options.cacheKey`，则直接以该 key 做 LRU 命中与并发 in-flight Promise 去重；未传时可基于输入标识（mapId/modifiedTime/transformId/resolutionId/version/showUnits/showGridBorder/maxWidth/maxHeight）生成确定性 key，若无法确定唯一性则跳过缓存直接返回一次性结果；
  - 每次 LRU 淘汰、`clearCache()` 或 `resetForTest()` 时，递增 `_cacheGeneration`（丢弃飞行中的过期写入）并对所有被淘汰条目执行 `backend.revokeUrl(entry.url)`，杜绝 Blob URL 内存泄漏；
  - 图片 `loadImage(sheetUrl)` 同样做按 URL 内存缓存与 in-flight 去重，避免一张地图重复解码同一张图集。
  - 对于 `SerialWar` + `showInitialWarData = true` 的分支，严格复用 `CommonMapView.showMapByWarData` 的数据解析优先级（`settingsForSfw.initialWarData` -> `settingsForMfw.initialWarData` -> `settingsForCaw` 校验 revision -> `settingsForRlw` 校验 revision -> `normalMapId` -> 直接使用当前 `warData`）。
- **`src/internal.ts` 导出位置**：置于 `VisualAssets_UnitIconLayers`（约第 467 行）之后：
  ```ts
  export * as VisualAssets_MapThumbnailRenderer from "./visualAssets/MapThumbnailRenderer.ts";
  ```

---

### 3.4 `src/uiBridges/MapPreviewBridge.ts`（新建，零 Egret）与 `src/stages/MapPreviewHost.ts`（新建，轨 B，全屏交互）

#### 3.4.1 `src/uiBridges/MapPreviewBridge.ts`

- **物理约束**：加入 `tests/infra-egret-boundary.test.mjs` 的 `EXPLICIT_GUARDED_FILES`，零 Egret / UI 宿主依赖。
- **仅全屏交互模式**：明确不提供 DOM 槽位矩形同步或透明挖洞 API。
- **导出 API**：
  ```ts
  export type MapPreviewSource =
      | {
          readonly kind               : "mapData";
          readonly mapRawData         : MapRawData;
          readonly gameConfig         : GameConfigs_GameConfig.GameConfig;
          readonly overridingPlayers? : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
      }
      | {
          readonly kind               : "warData";
          readonly warData            : SerialWar;
          readonly showInitialWarData : boolean;
          readonly overridingPlayers? : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
      };

  export interface MapPreviewOpenOptions {
      readonly source       : MapPreviewSource;
      readonly transformId? : Geometries_Constants.BoardViewTransformId;
      readonly paddings?    : { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
  }

  export interface MapPreviewSnapshot {
      readonly isOpen      : boolean;
      readonly isReady     : boolean;
      readonly transformId : Geometries_Constants.BoardViewTransformId;
      readonly revision    : number;
  }

  export interface MapPreviewAdapter {
      open                  : (options: MapPreviewOpenOptions) => Promise<void>;
      close                 : () => void;
      setBoardViewTransform : (transformId: Geometries_Constants.BoardViewTransformId) => boolean;
      rotateClockwise90     : () => boolean;
      rotateCounterClockwise90: () => boolean;
      flipHorizontal        : () => boolean;
      flipVertical          : () => boolean;
      resetTransform        : () => boolean;
      getSnapshot           : () => MapPreviewSnapshot;
      subscribe             : (listener: (snapshot: MapPreviewSnapshot) => void) => () => void;
  }

  export function bindAdapter(adapter: MapPreviewAdapter | null): void;
  export function open(options: MapPreviewOpenOptions): Promise<void>;
  export function close(): void;
  export function setBoardViewTransform(transformId: Geometries_Constants.BoardViewTransformId): boolean;
  export function rotateClockwise90(): boolean;
  export function rotateCounterClockwise90(): boolean;
  export function flipHorizontal(): boolean;
  export function flipVertical(): boolean;
  export function resetTransform(): boolean;
  export function getSnapshot(): MapPreviewSnapshot;
  export function subscribe(listener: (snapshot: MapPreviewSnapshot) => void): () => void;
  export function resetForTest(): void;
  ```
- **`src/internal.ts` 导出位置**：紧跟 `UiBridges_BoardCameraBridge`（约第 42 行之后）：
  ```ts
  export * as UiBridges_MapPreviewBridge from "./uiBridges/MapPreviewBridge.ts";
  ```

#### 3.4.2 `src/stages/MapPreviewHost.ts`（新建，Egret 宿主）

- **职责**：全屏交互预览容器宿主。打开时申请 `Stages_EgretHost.acquireRenderLease("map-preview")` 并等待 `ensureBoardReady()`，在 `Stages_StageManager.getLayer(Graphics_Constants.DisplayLayerId.Hud1)`（可配置或使用独立高于 `Hud0`、低于弹窗层的全屏层）挂载 `Ui_Components_UiZoomableMap.UiZoomableMap`（尺寸 `100% × 100%`，启用拖拽与滚轮缩放）；关闭时立即 `clearMap()`、从层级移除并释放渲染租约停帧。
- **导出 API**：
  ```ts
  export interface MapPreviewHostRuntimeAdapter {
      ensureBoardReady   : () => Promise<unknown>;
      acquireRenderLease : (owner: string) => () => void;
      getHostLayer       : () => Ui_Interfaces_IUiLayer.IUiLayer | null;
      createZoomableMap  : () => Ui_Interfaces_IUiZoomableMap.IUiZoomableMap;
  }

  export function install(): () => void;
  export function setRuntimeAdapterForTest(adapter: Partial<MapPreviewHostRuntimeAdapter> | null): void;
  export function resetForTest(): void;
  ```
- **关键防竞态契约**：维护 `_openGeneration`；快速 `open A -> close` 或 `open A -> open B` 时，旧 `open A` 异步完成必须丢弃且绝不重新挂载或泄漏渲染租约。
- **与 `LegacyUiShell` 接线**：`LegacyUiShell.install()` 中调用 `Stages_MapPreviewHost.install()`（未来 React 壳按需懒加载时同样只需调用 `Stages_MapPreviewHost.install()`）。
- **`src/internal.ts` 导出位置**：置于 `Ui_Components_UiZoomableMap`（约第 1177 行）之后：
  ```ts
  export * as Stages_MapPreviewHost from "./stages/MapPreviewHost.ts";
  ```

---

### 3.5 `src/appSessions/WarSessionController.ts`（新建，零 Egret）与 7 个旧面板清理

- **物理约束**：位于 `src/appSessions/`，自动受 `GUARDED_PREFIXES` 永久保护（零 Egret、零 UI、零 `*_View_*`）。
- **安装位置**：`AppSessions_AppCore.bootstrap()` 中调用 `AppSessions_WarSessionController.install()`，在 `AppCore.resetForTest()` 中调用 `AppSessions_WarSessionController.resetForTest()`。
- **收口的 5 类隐藏副作用与精确条件**：
  1. **`MpwTopPanel` 超时自动踢人轮询**：
     - 监听 `TimeTick`；
     - 仅当当前场景为 `MultiPlayerWar`、且 `war.getWarId() != null`、`!war.getIsExecutingAction()`、`war.checkIsBoot()` 时调用 `MultiPlayerWar_Model_MpwProxy.reqMpwCommonHandleBoot(warId)`。
  2. **`MeTopPanel` 地图编辑器定时自动保存**：
     - 监听 `TimeTick`；
     - 仅当当前场景为 `MapEditorWar`、`autoSaveTime = Users_Model.getSelfMapEditorAutoSaveTime()` 非空且 `Timer_TimerModel.getServerTimestamp() % autoSaveTime === 0`、`war.getIsMapModified()`、`!war.getIsReviewingMap()`、`slotIndex !== await MapEditor_Models_MeModel.getReviewingMapSlotIndex()` 时执行 `serializeForMap()` -> 校验错误则 `UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0304))`，否则调用 `MapEditor_Models_MeProxy.reqMeSubmitNormalMap(...)`。
     - 需增加 `_isAutoSaving` 重入锁，防止慢序列化期间连续 `TimeTick` 并发触发多次保存；异步完成后需核对 `_activeWar === war` 且代次未变更，防止切出编辑器后误提交。
  3. **`MpwSidePanel` & `SpwSidePanel` 右键取消 `ActionPlanner` 回 `Idle`**：
     - 监听 `MouseRightButtonClicked`（默认 priority `0`，低于 `CommonConfirmPanel` 的 priority `10`，保留确认弹窗右键拦截语义）；
     - 仅当当前场景为 `MultiPlayerWar` 或 `SinglePlayerWar`，且 `!war.getIsExecutingAction()`、`!planner.checkIsStateRequesting()` 时调用 `ActionPlanners_States_Idle.Idle.getInstance().apply(planner)`。
  4. **CO BGM 自动切换（6 个面板 + 单人悔棋/重做）**：
     - 监听 `BwPlayerIndexInTurnChanged`、`BwCoUsingSkillTypeChanged`、`SpwRetractStateLoaded`；
     - 当存在活跃非编辑器战场（`MultiPlayerWar`、`SinglePlayerWar`、`ReplayWar`、`HalfwayReplayWar`）时统一调用：
       ```ts
       Sounds_SoundPlayer.playCoBgmWithWar({
           war                            : war,
           force                          : false,
           coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
       });
       ```
     - **零重复**：同步移除 `MpwTopPanel`、`MpwSidePanel`、`SpwTopPanel`、`SpwSidePanel`、`RwTopPanel`、`HrwTopPanel` 以及 `SpwSidePanel._onTouchedBtnUndo` / `_onTouchedBtnRedo` 中对 `playCoBgmWithWar` 的重复调用（注意 `SpwSidePanel` 仍需 `Notifications_Dispatcher.dispatch("SpwRetractStateLoaded")` 以触发控制器切 BGM 与 `WarHudStore` 刷新）。
  5. **回放 / 半程回放共享控制命令与键盘快捷键**：
     - 导出共享控制函数（兼容 `ReplayWar_Model_RwWarBase.RwWarBase`，覆盖 `RwWar` 与 `HrwWar`）：
       ```ts
       export function replayRewindAction(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean>;
       export function replayRewindTurn(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean>;
       export function replayRewindBegin(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean>;
       export function replayForwardAction(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean>;
       export function replayForwardTurn(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean>;
       export function replayForwardEnd(war: ReplayWar_Model_RwWarBase.RwWarBase): Promise<boolean>;
       export function replayPlay(war: ReplayWar_Model_RwWarBase.RwWarBase): boolean;
       export function replayPause(war: ReplayWar_Model_RwWarBase.RwWarBase): void;
       export function replayTogglePlayPause(war: ReplayWar_Model_RwWarBase.RwWarBase): void;
       export function replayPlaySingleAction(war: ReplayWar_Model_RwWarBase.RwWarBase): boolean;
       ```
     - 所有前置校验与 Toast 提示完全对齐原 `RwTopPanel` / `HrwTopPanel`（经由 `UiBridges_AppUiBridge.showToast` / `showToastLang`）；`replayForwardEnd` 使用 `UiBridges_AppUiBridge.openBlock(...)` 并以 `try/finally` 确保 `UiBridges_AppUiBridge.closeBlock()` 必执行。
     - 仅在活跃场景为 `ReplayWar` 或 `HalfwayReplayWar` 时，向 `Keyboard_KbManager` 注册监听（`priority: 1`，键位与现网 100% 一致）：
       - `Num3`：`Alt` -> `replayRewindBegin`，否则 -> `replayForwardEnd`；
       - `Num2`：`Alt` -> `replayRewindTurn`，否则 -> `replayForwardTurn`；
       - `Num1`：`Alt` -> `replayRewindAction`，否则 -> `replayForwardAction`；
       - `Whitespace`：`Shift` -> `replayPlaySingleAction`，否则 -> `replayTogglePlayPause`。
       - 每个命中按键均播放 `ButtonNeutral01` 并置 `data.isHandled = true`。
     - `RwTopPanel` 与 `HrwTopPanel` 移除自身 `_setKeyboardListener` 与重复回放逻辑，按钮改为直接委托上述共享函数。
- **测试辅助与导出**：
  - 提供 `install()`（返回幂等卸载函数）、`resetForTest()`、`getActiveWar()` 及可选的运行时测试依赖（避免单测被迫触碰真实网络/音频）。
  - `src/internal.ts` 导出位置：置于 `AppSessions_AppCore`（约第 1210 行）之前：
    ```ts
    export * as AppSessions_WarSessionController from "./appSessions/WarSessionController.ts";
    ```

---

### 3.6 `src/appSessions/WarHudStore.ts`（新建，零 Egret）

- **物理约束**：位于 `src/appSessions/`，自动受 `GUARDED_PREFIXES` 永久保护（零 Egret、零 UI、零 `*_View_*`、零异步 `CachedDataAccessor` 用户资料/在线态查询）。
- **切片结构与不可变快照**：
  ```ts
  export type WarHudSliceKey =
      | "meta"
      | "turn"
      | "players"
      | "weather"
      | "cursor"
      | "actionPlanner"
      | "persistentText"
      | "replay"
      | "mapEditor";

  export interface WarHudMetaSlice {
      readonly sceneType  : "MultiPlayerWar" | "SinglePlayerWar" | "ReplayWar" | "HalfwayReplayWar" | "MapEditorWar";
      readonly warId      : number | null;
      readonly warType    : WarTypes_Constants.WarTypeId;
      readonly isRunning  : boolean;
      readonly isEnded    : boolean;
      readonly isExecutingAction : boolean;
  }

  export interface WarHudTurnSlice {
      readonly turnIndex         : number;
      readonly phaseCode         : Turns_Constants.PhaseCode;
      readonly playerIndexInTurn : number;
      readonly bootRestTime      : number | null;
  }

  export interface WarHudPlayerSummary {
      readonly playerIndex          : number;
      readonly teamIndex            : number;
      readonly userId               : number | null;
      readonly aliveState           : Players_Constants.AliveStateId;
      readonly fund                 : number;
      readonly coId                 : number;
      readonly coCategoryId         : number | null;
      readonly coCurrentEnergy      : number | null;
      readonly coMaxEnergy          : number | null;
      readonly coPowerEnergy        : number | null;
      readonly coSuperPowerEnergy   : number | null;
      readonly coUsingSkillType     : CoSkills_Constants.SkillTypeId;
      readonly skinId               : number;
      readonly isPlayerInTurn       : boolean;
  }

  export interface WarHudWeatherSlice {
      readonly currentWeatherType : number;
      readonly expireTurnIndex    : number | null;
      readonly desc               : string | null;
  }

  export interface WarHudCursorSlice {
      readonly gridX              : number;
      readonly gridY              : number;
      readonly tileSummary        : { readonly tileType: number; readonly baseType: number; readonly objectType: number; readonly playerIndex: number; readonly capturePoint: number | null; readonly defenseAmount: number; readonly customName: string | null; readonly buffTypeIds: readonly number[] } | null;
      readonly unitSummary        : { readonly unitId: number; readonly unitType: number; readonly playerIndex: number; readonly hp: number; readonly fuel: number; readonly primaryAmmo: number | null; readonly actionState: Units_Constants.ActionStateId; readonly isDived: boolean; readonly isCapturing: boolean; readonly isBuilding: boolean; readonly customName: string | null; readonly buffTypeIds: readonly number[] } | null;
  }

  export interface WarHudActionPlannerSlice {
      readonly stateId           : ActionPlanners_Constants.StateId;
      readonly prevStateId       : ActionPlanners_Constants.StateId;
      readonly isRequesting      : boolean;
      readonly destination       : { readonly x: number; readonly y: number } | null;
      readonly tileProductionGrid: { readonly x: number; readonly y: number } | null;
      readonly availableActions  : readonly { readonly actionType: Units_Constants.ActionTypeId; readonly unitWeaponTypeId: number | null }[];
  }

  export interface WarHudPersistentTextSlice {
      readonly lines : readonly string[];
  }

  export interface WarHudReplaySlice {
      readonly isAutoReplay    : boolean;
      readonly isTickingReplay : boolean;
      readonly isInBeginning   : boolean;
      readonly isInEnd         : boolean;
  }

  export interface WarHudMapEditorSlice {
      readonly isMapModified   : boolean;
      readonly isReviewingMap  : boolean;
      readonly mapSlotIndex    : number;
  }

  export interface WarHudSnapshot {
      readonly revision       : number;
      readonly meta           : WarHudMetaSlice | null;
      readonly turn           : WarHudTurnSlice | null;
      readonly players        : readonly WarHudPlayerSummary[] | null;
      readonly weather        : WarHudWeatherSlice | null;
      readonly cursor         : WarHudCursorSlice | null;
      readonly actionPlanner  : WarHudActionPlannerSlice | null;
      readonly persistentText : WarHudPersistentTextSlice | null;
      readonly replay         : WarHudReplaySlice | null;
      readonly mapEditor      : WarHudMapEditorSlice | null;
  }
  ```
- **导出 API**：
  ```ts
  export type WarHudListener = (snapshot: WarHudSnapshot) => void;

  export function install(): () => void;
  export function getSnapshot(): WarHudSnapshot;
  export function subscribe(listener: WarHudListener): () => void;
  export function extractPersistentTextLines(war: BaseWar_Model_War.War): readonly string[];
  export function flushSyncForTest(): WarHudSnapshot;
  export function resetForTest(): void;
  ```
- **微任务合批与结构共享契约**：
  - 安装时订阅 `AppSessions_SceneStore` 与对应战场通知（`BwTurnIndexChanged`、`BwTurnPhaseCodeChanged`、`BwPlayerIndexInTurnChanged`、`BwPlayerFundChanged`、`BwCoEnergyChanged`、`BwCoUsingSkillTypeChanged`、`BwCoIdChanged`、`BwOverridingSkinIdChanged`、`BwForceWeatherTypeChanged`、`BwCursorGridIndexChanged`、`BwTileChanged`、`BwTileBuffChanged`、`BwTileCustomNameArrayChanged`、`BwTileCustomNameIdChanged`、`BwUnitChanged`、`BwUnitCustomNameArrayChanged`、`BwUnitCustomNameIdChanged`、`ActionPlannerStateSet`、`WarOperationNormalExecuted`、`LanguageChanged`、`ReplayTick`、`ReplayAutoReplayChanged`、`SpwRetractStateLoaded`、`MeDrawerModeChanged`、`TimeTick`（仅 `turn.bootRestTime` 变更时标脏 `turn`））。
  - 事件回调**只**向 `_dirtySlices: Set<WarHudSliceKey>` 添加受影响切片并调度单个 `queueMicrotask(_flushIfDirty)`。
  - `_flushIfDirty()` 仅重算 `_dirtySlices` 中的切片，其余切片直接**复用原冻结对象引用**；`SpwRetractStateLoaded`、`ReplayTick`、切场景时标脏全部切片。
  - **`getSnapshot()` 同步一致性保证**：若 `_dirtySlices.size > 0`，立即同步执行 `_computeSnapshot()`（不丢弃已调度的 microtask，或直接清空 dirty 并仅发布一次变化），确保调用方永远读到与底层 `War` 一致的最新态。
  - 全部切片对象与顶层快照均 `Object.freeze(...)`。
- **安装位置**：`AppSessions_AppCore.bootstrap()` 中调用 `AppSessions_WarHudStore.install()`，`AppCore.resetForTest()` 中调用 `AppSessions_WarHudStore.resetForTest()`。
- **`src/internal.ts` 导出位置**：紧跟 `AppSessions_WarSessionController`、置于 `AppSessions_AppCore`（约第 1210 行）之前：
  ```ts
  export * as AppSessions_WarHudStore from "./appSessions/WarHudStore.ts";
  ```

---

## 4. 里程碑拆解（M1–M5）与验收标准

| 里程碑 | 目标 | 涉及文件 | 测试要求 | 验收标准 |
| --- | --- | --- | --- | --- |
| **M1** | `BoardHost` 取代 `BwWarPanel` 直接挂载 `WarView` + `WarView` 动态安全区与持久文本开关 | `src/stages/BoardHost.ts`（新建）<br>`src/baseWar/view/WarView.ts`<br>`src/uiBridges/LegacyScenePanelSync.ts`<br>`src/uiBridges/LegacyUiShell.ts`<br>`src/internal.ts` | 新增 `tests/board-host.test.mjs` | 1. `LegacyScenePanelSync.ts` 不再打开 `BwWarPanel`；<br>2. 进入/切换/退出 5 类战场场景均正确申请/释放 `war-board` 渲染租约并防异步代次竞态；<br>3. `WarView.setLegacyPersistentTextVisible(false)` 可独立关闭旧文本而不影响 `War` 逻辑；<br>4. 现网 5 类战场模式实机正常显示并淡入。 |
| **M2** | `BoardCameraBridge` 零 Egret 双向投影与动态安全区 + `BwUnitActionsPanel` 接入 | `src/uiBridges/BoardCameraBridge.ts`（新建）<br>`src/stages/BoardHost.ts`<br>`src/baseWar/view/BwUnitActionsPanel.ts`<br>`src/internal.ts`<br>`tests/infra-egret-boundary.test.mjs` | 新增 `tests/board-camera-bridge.test.mjs`；更新 `tests/infra-egret-boundary.test.mjs` | 1. `BoardCameraBridge` 受 AST 守卫锁定，零 Egret / UI / `*_View_*` 依赖；<br>2. `stage <-> viewport` 双向换算、`gridToViewportRect` / `viewportToGrid` 在旋转翻转与不同 `ScreenAdapter` 缩放比下数学精确；<br>3. `viewport` / `stage` 双单位动态安全区在 resize 时正确重算；<br>4. 现网 `BwUnitActionsPanel` 定位追随拖拽/缩放/旋转翻转完全等价。 |
| **M3** | 地图预览双轨：零 Egret 静态 2D 缩略图 + 全屏 `MapPreviewHost` | `src/visualAssets/MapThumbnailRenderer.ts`（新建）<br>`src/uiBridges/MapPreviewBridge.ts`（新建）<br>`src/stages/MapPreviewHost.ts`（新建）<br>`src/uiBridges/LegacyUiShell.ts`<br>`src/internal.ts`<br>`tests/infra-egret-boundary.test.mjs` | 新增 `tests/map-thumbnail-renderer.test.mjs`、`tests/map-preview-host.test.mjs`；更新 `tests/infra-egret-boundary.test.mjs` | 1. `MapThumbnailRenderer` 与 `MapPreviewBridge` 受 AST 守卫锁定；<br>2. 轨 A 支持 `MapRawData` 与 `SerialWar`（含 `showInitialWarData`、`overflowTop`、sea/ground/air 排序）、LRU 淘汰与 `revokeObjectURL` 回收、并发去重；<br>3. 轨 B 仅全屏交互模式，打开申请/关闭释放 `map-preview` 租约，快速开关防代次竞态；<br>4. 12 个旧地图预览面板零改动。 |
| **M4** | `WarSessionController` 收口全部 5 类隐藏副作用 + 清理 7 个旧面板重复代码 | `src/appSessions/WarSessionController.ts`（新建）<br>`src/appSessions/AppCore.ts`<br>`src/multiPlayerWar/view/MpwTopPanel.ts`<br>`src/multiPlayerWar/view/MpwSidePanel.ts`<br>`src/singlePlayerWar/view/SpwTopPanel.ts`<br>`src/singlePlayerWar/view/SpwSidePanel.ts`<br>`src/replayWar/view/RwTopPanel.ts`<br>`src/halfwayReplayWar/view/HrwTopPanel.ts`<br>`src/mapEditors/views/MeTopPanel.ts`<br>`src/internal.ts` | 新增 `tests/war-session-controller.test.mjs`；回归 `tests/app-core-bootstrap.test.mjs`、`tests/infra-egret-boundary.test.mjs` | 1. `WarSessionController` 零 Egret 依赖（受 `src/appSessions/` 前缀守卫锁定）；<br>2. Boot 轮询、编辑器自动保存（含重入锁与切场景防误交）、右键回 `Idle`（保留 priority 10 拦截）、CO BGM 切换、回放快捷键（`Num1-3`/`Alt`/`Space`/`Shift`）及共享命令（含 `forwardEnd` `try/finally` `closeBlock`）单测全覆盖；<br>3. 7 个旧面板零重复副作用监听，实机确认无双重 BGM/双重提交/快捷键冲突。 |
| **M5** | `WarHudStore` 不可变同步快照与微任务合批 + 全量回归 | `src/appSessions/WarHudStore.ts`（新建）<br>`src/appSessions/AppCore.ts`<br>`src/baseWar/view/WarView.ts`<br>`src/internal.ts` | 新增 `tests/war-hud-store.test.mjs`；全量 `npm test` + `npm run check` + 目标文件 ESLint + `npm run build` | 1. `WarHudStore` 零 Egret、零 `*_View_*`、零异步 `CachedDataAccessor`；<br>2. 单调用栈多次通知合批为 1 次广播，未变切片复用引用；<br>3. `getSnapshot()` 遇 dirty 切片按需同步补算返回最新一致态；<br>4. 全量单测、类型检查、ESLint、构建通过，浏览器实机冒烟无异常。 |

> **实施提示**：M5 中 `extractPersistentTextLines(war)` 若在 M1 就需要供 `WarView.updatePersistentText()` 调用，可在 M1 暂存为 `WarView.ts` 内局部实现，并在 M5 新建 `WarHudStore.ts` 时一并收口迁出为单一实现源。

### 统一校验命令（Windows PowerShell）

```powershell
# 类型检查
npm run check

# 聚焦单测（按当前里程碑选择）
node --experimental-vm-modules --test tests/board-host.test.mjs
node --experimental-vm-modules --test tests/board-camera-bridge.test.mjs
node --experimental-vm-modules --test tests/map-thumbnail-renderer.test.mjs
node --experimental-vm-modules --test tests/map-preview-host.test.mjs
node --experimental-vm-modules --test tests/war-session-controller.test.mjs
node --experimental-vm-modules --test tests/war-hud-store.test.mjs
node --experimental-vm-modules --test tests/app-core-bootstrap.test.mjs
node --experimental-vm-modules --test tests/infra-egret-boundary.test.mjs
node --experimental-vm-modules --test tests/internal-modules.test.mjs
node --experimental-vm-modules --test tests/imports.test.mjs

# 改动文件 ESLint 检查
npx eslint src/stages/BoardHost.ts src/stages/MapPreviewHost.ts src/uiBridges/BoardCameraBridge.ts src/uiBridges/MapPreviewBridge.ts src/visualAssets/MapThumbnailRenderer.ts src/appSessions/WarSessionController.ts src/appSessions/WarHudStore.ts src/appSessions/AppCore.ts src/baseWar/view/WarView.ts src/baseWar/view/BwUnitActionsPanel.ts src/uiBridges/LegacyScenePanelSync.ts src/uiBridges/LegacyUiShell.ts

# M5 全量回归与构建
npm test
npm run build
```

---

## 5. 风险、踩坑点与后续阶段衔接

1. **`BoardHost` / `MapPreviewHost` 异步竞态与租约泄漏**：
   - `ensureBoardReady()` 为异步操作。若用户快速切换 `War A -> Lobby` 或 `open A -> close -> open B`，必须依靠递增 `_mountGeneration` / `_openGeneration` 在 `await` 返回后立即校验；过期结果必须丢弃且释放对应的 `EgretHost` 渲染租约。
2. **`ScreenAdapter` 缩放与 `getCanvasBoundingClientRect()` 偏移**：
   - `StageManager.ScreenAdapter` 会基于 `stageScale` 和 viewport 宽高比动态计算 `stageWidth/stageHeight` 与 `displayWidth/displayHeight`，导致 1 个 Stage 逻辑像素 ≠ 1 个 CSS 像素。`BoardCameraBridge` 严禁直接把 Egret `localToGlobal` 结果当成 CSS 坐标使用，必须统一经由 `rect.width / stageWidth`、`rect.height / stageHeight` 与 `rect.left`/`rect.top` 换算。
   - 测试中需专门覆盖非 1:1 比例及 canvas 左/上存在偏移（如侧栏/刘海安全区）的场景。
3. **高建筑 `overflowTop = gridHeight` 与 Blob URL 回收**：
   - `TileIconLayers` 中存在高建筑（`overflowTop = gridHeight`）。`MapThumbnailRenderer` 绘制第 0 行时必须把内容整体下移 `gridHeight`，否则山脉、总部、导弹井等顶部会被画布上边缘裁掉。
   - LRU 淘汰与 `clearCache()` 必须调用 `revokeUrl`，且当某张缩略图处于异步生成途中遭遇 `clearCache()` 时，通过 `_cacheGeneration` 阻止旧结果回写并立即释放刚创建的临时 URL。
4. **右键优先级与 `InputGate` 屏蔽交互**：
   - `CommonConfirmPanel` 通过监听 `MouseRightButtonClicked`（priority `10`）阻断底层取消操作；`WarSessionController` 注册的右键回 `Idle` 监听必须保持默认 priority `0`，确保弹窗打开时右键仍被正确拦截。
   - 未来 React Modal 开启时直接调用 `Helpers_InputGate.pushModalBlocker()` 即可在源头阻断画布右键与键盘事件。
5. **`replayForwardEnd` 异常与 `AppUiBridge.closeBlock()` 对称性**：
   - 原 `RwTopPanel` / `HrwTopPanel` 未用 `try/finally` 包裹 `loadCheckpoint(...)`。迁入 `WarSessionController` 后必须使用 `try { ... } finally { UiBridges_AppUiBridge.closeBlock(); }`，防止加载抛错导致全屏遮罩永久卡死。
6. **`WarHudStore` 边界纪律与同步补算**：
   - `WarHudStore` 绝对不能引用 `BaseWar_View_WarView`（避免违反 `src/appSessions/` 对 `*_View_*` 的 AST 守卫），也不能把 `Users_Model` 的异步 `CachedDataAccessor` 查头像/昵称/在线态逻辑揉入其中。
   - `getSnapshot()` 遇 `_dirtySlices.size > 0` 必须同步补算返回一致态；同时注意不要在一次同步补算后又被遗留 microtask 重复广播同一份快照。
7. **与 Phase 1 / Phase 3 的衔接**：
   - **Phase 1（可独立并行推进）**：`MessageContainer.request_id` + `Networks_Manager.request()`、`CachedDataAccessor` 修复与 `getSnapshot/subscribe/invalidate`、以及 `Auth/Connectivity/Locale` 异步友好型 Store；
   - **Phase 3（引入 React + Tailwind 之前）**：拆分 `src/internal.ts` 为分层 Headless Facade（使 React 首屏无需打包 Egret）、补全 `src/visualAssets/` 非棋盘图标解析（CO 头像/勋章/属性图标）、落地 `SceneRouteCodec` 与发布脚本去正则化。
   - 完成 Phase 1 + Phase 2 + Phase 3 后，React 壳即可直接消费 `BoardHost`、`BoardCameraBridge`、`MapThumbnailRenderer`、`MapPreviewBridge`、`WarSessionController` 与 `WarHudStore`，按 `AppUiBridge.patchHandler` → `PanelOverrideRegistry` → 战场 HUD 顺序零停服渐进替换。
