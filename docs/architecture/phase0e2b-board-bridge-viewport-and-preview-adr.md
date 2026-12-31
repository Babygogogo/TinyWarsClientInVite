# Phase 0E-2b：Board 桥接收口、零 `asConcrete*` 跨仓清理、`viewport` 实测对齐与嵌入式地图预览 ADR 设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前 **Phase 0E-2b**（含 `TinyWarsExternals` 联动清理废弃 `BwWarPanel.exml`）的全部设计与验收方案，包括：提升 `IBoardFieldView` 4 组图层显隐接口、清零 Legacy 业务层最后 5 处 `asConcrete*` 越层强转、跨仓删除废弃 `BwWarPanel` 与 `BwWarPanel.exml` 并重建 `AllSkins.json`、新增零白名单 `asConcrete*` AST 边界守卫、`BoardCameraBridge` 独立 2 态悬停格通道与 `MeTopPanel` 去轮询、`index.html` 移动端视口补齐、嵌入式地图预览方案 A ADR，以及真实 Chrome 下 `"viewport"` 适配模式与 `MapThumbnailRenderer` 的四场景 E2E 验收方案。  
> **对齐状态**：已于 2026-12-28 完成双仓只读代码审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：Phase 0A ~ 0E-2a（含 [phase0e2a-webgl-context-loss-recovery.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0e2a-webgl-context-loss-recovery.md)）均已验收通过。

---

## 1. 背景、目标、已确认的 5 项核心决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端计划将除**战场棋盘**与**全屏交互式地图预览**外的全部 UI 重构为 **React + Tailwind**（不做 URL 路由），Egret 仅保留战场棋盘与地图预览渲染。在执行 `npm install react` 之前，Phase 0E-2b 聚焦闭环 Board ↔ Core 桥接边界、视口实测与嵌入式地图预览架构决策，解决以下 **5 个实测缺口**：

1. **Legacy 业务面板残留最后 5 处 `Stages_BoardRuntime.asConcrete*` 越层强转及 1 处废弃 `BwWarPanel`**：[BwBoardTransformPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwBoardTransformPanel.ts#L63-L111)、[BwDamagePreviewPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts#L484)、[MeVisibilityPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeVisibilityPanel.ts#L92)、[SpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwTopPanel.ts#L218)、[MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts#L375-L406) 仍直接强转具体 Egret View；废弃的 [BwWarPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwWarPanel.ts#L22) 及其上游皮肤 `BwWarPanel.exml` 仍保留在双仓中，妨碍实现零白名单静态边界守卫。
2. **`MeTopPanel` 每帧轮询悬停格且 `PointerInput` 缺清理信号**：[MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts#L174) 仍挂 `addAutoEnterFrameListener` 每帧轮询 `Helpers_PointerInput.getMouseX()/getMouseY()` 计算鼠标悬停格；且 [PointerInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts#L499-L507) 在 `pointerleave` 与 `cancelAllActivePointers()` 清零鼠标坐标时尚未通知外部清理悬停状态。
3. **`BwDamagePreviewPanel._updatePosition()` 未完全走桥接**：[BwDamagePreviewPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts#L474-L505) 同时直接依赖 `Stages_BoardRuntime`、`Stages_StageManager` 与本地 `getGridWidth`/`getGridHeight`，尚未对齐 [BwUnitActionsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwUnitActionsPanel.ts#L161-L180) 使用 `UiBridges_BoardCameraBridge`。
4. **`"viewport"` 适配模式缺乏真实浏览器实测且 `index.html` 缺移动端安全区视口声明**：[StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts#L105-L118) 的 `"viewport"` 模式及 `BoardCameraBridge` / `MapPreviewHost` 的 `safeAreaInsets(unit: "viewport")` 目前仅覆盖 Node VM 单测，尚未在真实 Chrome（含奇数视口偶化偏移、高 DPR、旋转缩放）下验证；且 [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html#L7-L34) 缺少 `viewport-fit=cover`、`100dvh` 与 `overscroll-behavior: none`。
5. **嵌入式地图预览架构尚未落盘 ADR 且 `MapThumbnailRenderer` 未经浏览器端实测**：目前仍有 **10 个**旧 Legacy 面板内嵌 `IUiZoomableMap`，而 Core 层的 [MapThumbnailRenderer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/MapThumbnailRenderer.ts) 尚无生产调用方，亟需正式拍板双轨策略并在真实 Chrome 中完成对等性验证。

### 1.2 已确认的 5 项核心决策（2026-12-28）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | `MeVisibilityPanel` 图层显隐抽象 | **方案 A：提升至 Core `IBoardFieldView` 接口** | 在 [BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts) 的 `IBoardFieldView` 新增 4 组 `get/set{TileBases,TileDecorations,TileObjects,Units}Visible`；[FieldView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/fields/FieldView.ts#L105-L131) 已有完全同名实现零代码改动；`MeVisibilityPanel` 直接经接口调用，与 `0E-3` 的 `MeEditorStore` 零重叠、零新增 Barrel 模块。 |
| 2 | `BoardCameraBridge` 悬停格事件化模型 | **方案 C：独立悬停订阅通道 + 简化 2 态** | 新增 `getHoverSnapshot()` / `subscribeHoverChanged()` / `setHoveredGridIndex()` 与公共纯投影 `stagePointToGrid()`，快照为 `{ gridIndex: GridIndex | null; revision: number }`（合并离开画布与出图界），按格坐标精确去重，严格独立于 `subscribeCameraChanged` 以免高频划格触发相机监听方重渲；`PointerInput` 补轻量 PC 鼠标位置清理监听给 `BoardHost` 防地图贴边时悬停格卡死。 |
| 3 | 静态边界守卫与 `BwWarPanel` / `BwDamagePreviewPanel` 清理深度 | **方案 B（跨仓清理）** | 同步删除废弃的 [BwWarPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwWarPanel.ts)、`src/internalLegacy.ts:46`、`src/gamePanels/Dict.ts`（L38/L412/L1045–1051）、更新 `tests/scene-navigation-boundary.test.mjs:87`，并删除 `../TinyWarsExternals/utils/UiSkinGenerator/resource/skins/baseWar/BwWarPanel.exml` 后运行 `UiSkinGenerator/publish.bat` 重建 `AllSkins.json`；在 [infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) 新增 TypeScript AST 静态守卫，**零白名单**禁止 Legacy 模块调用 `Stages_BoardRuntime.asConcrete*`；`BwDamagePreviewPanel.ts` 改走 `BoardCameraBridge.gridToStageRect()` + `getCameraSnapshot()` 一并去除 `Stages_StageManager` 依赖；`SpwTopPanel.ts:218` 直接调 Core `Geometries_Utils_BoardViewTransform.saveBoardViewTransformId(war, warView.getBoardViewTransformId())`（无需扩 `IBoardWarView`）。 |
| 4 | 嵌入式地图预览与 `MapThumbnailRenderer` 边界 | **方案 A：落盘方案 A ADR（不动 10 个旧面板）+ Chrome 真机实测 `MapThumbnailRenderer`** | 正式拍板：未来 React 卡片/列表内嵌预览走 `VisualAssets_MapThumbnailRenderer`（Canvas2D/`OffscreenCanvas`），点击缩放交互走全屏 `UiBridges_MapPreviewBridge`（`Stages_MapPreviewHost`）；暂不改动 10 个旧 `IUiZoomableMap` 面板；在 Chrome 真机对比 `MapThumbnailRenderer` 与 `CommonMapView`（`res01`/`res02` + 旋转翻转 + DPR + LRU 释放），仅修实测缺陷，不新增迷雾/标记/位置号等新特性。 |
| 5 | `index.html` 边界与 `"viewport"` 真机验收 | **方案 B：补齐 `index.html` 视口声明 + Chrome 四场景实测** | 在 [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html) 补齐 `viewport-fit=cover`、`height: 100dvh`（保留 `height: 100%` 兜底）与 `overscroll-behavior: none`（保持与 [utils/publisher/index.js](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js) 正则替换及 `DOM_IDS`/`DOM_Z_INDEX` 完全兼容）；在真实 Chrome 下完成桌面 `1280×720@1x`、奇数尺寸 `1281×721@1x`、移动高 DPR `390×844@2x`（含 `safeAreaInsets(unit: "viewport")`）与 `MapThumbnailRenderer` 共 4 组实测。 |

### 1.3 显式非目标（Non-Goals）
以下事项不属于 Phase 0E-2b，**施工时严禁顺手改动**：
- **Phase 0E-3**：`SpwTopPanel`/`MeTopPanel` 协议副作用上提、`WarHudStore`/`MeEditorStore`、`BwWarHudCoordinator` 下沉、`BwCursorView` 业务快捷键剥离并接入 `warBackHandler`、`LocalGateway` 返回 `Promise`。
- **Phase 0D-5 / 后续三仓**：65 个只读 `Nmh*Get*` 限流码拉齐 `0001`、4 组 `1/100s` 大包接口摘要/分片、`CommonText.json` 按语言拆包、独立错误上报接口。
- 改造 10 个旧 Legacy `IUiZoomableMap` 面板；为 `MapThumbnailRenderer` 新增迷雾、网格标记、位置编号等旧版 `CommonMapView` 也不具备的新渲染特性。
- 修改 `DOM_IDS` / `DOM_Z_INDEX`、`utils/publisher/index.js`、`CommonProto.proto`、`TinyWarsGameServerCs`、`default.res.json`、`CommonText.json` 或根 `README.md`。
- 安装 React / Tailwind / 任何新 npm 依赖；新增 `src/internal.ts` 或 `src/internalBoard.ts` Barrel 模块；未获明确指令时执行 `git stage` / `git commit`。

---

## 2. 双仓现状代码审计总览与目标架构图

### 2.1 全量 `asConcrete*` 与受影响文件审计表

| 层级 | 文件与行号 | 现存状况 | 0E-2b 处置方案 |
|---|---|---|---|
| **Legacy 业务面板 (5)** | [BwBoardTransformPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwBoardTransformPanel.ts#L63-L111) | L63/L75/L87/L99/L111 共 5 处 `asConcreteWarView` | 改调 `UiBridges_BoardCameraBridge` 现成 5 个变换命令，移除 `Stages_BoardRuntime` 导入 |
| | [BwDamagePreviewPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts#L474-L505) | L484 `asConcreteWarView`、L18/L492 `Stages_StageManager`、L9/L32–33/L497–498 `Graphics_Utils` 与 `getGridWidth`/`getGridHeight` | 改用 `BoardCameraBridge.gridToStageRect()` 与 `getCameraSnapshot()`，移除三项冗余依赖 |
| | [MeVisibilityPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeVisibilityPanel.ts#L90-L93) | L92 `asConcreteFieldView` + `type Fields_FieldView` | 改为返回 `UiBridges_BoardViewFactory.IBoardFieldView \| undefined`，移除强转与导入 |
| | [SpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwTopPanel.ts#L215-L220) | L218 `asConcreteWarView(warView).saveBoardViewTransformId()` | 改调 Core `Geometries_Utils_BoardViewTransform.saveBoardViewTransformId(war, warView.getBoardViewTransformId())`（保留 `_onNotifyMsgSpmCreateSfw` 副作用位置不变，留归 `0E-3`） |
| | [MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts#L174) & [L375-L406](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts#L375-L406) | L174 `addAutoEnterFrameListener` 每帧轮询；L381 `asConcreteWarView`；L389–390 `Helpers_PointerInput.getMouseX/Y`；L13/L397 仅此处使用 `AuxiliaryTypes_GridIndex` | 移除轮询与强转/导入，订阅 `BoardCameraBridge.subscribeHoverChanged`（2 态简化） |
| **废弃 `BwWarPanel` (跨仓)** | [BwWarPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwWarPanel.ts#L22)<br>[internalLegacy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalLegacy.ts#L46)<br>[Dict.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Dict.ts#L38), [L412](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Dict.ts#L412), [L1045-L1051](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Dict.ts#L1045-L1051)<br>[BwWarPanel.exml](file:///d:/Project/TinyWars/TinyWarsExternals/utils/UiSkinGenerator/resource/skins/baseWar/BwWarPanel.exml) | `Dict.ts` 总面板数 `362`（`Scene` 层 `41` 个，其中 `BwWarPanel` 唯一废弃）；经核查双仓 `default.res.json` 与其余 `.exml` 均零引用 `BwWarPanel` | 跨仓物理删除 `.ts` 与 `.exml`，移除 Barrel/Dict 注册，运行 `UiSkinGenerator/publish.bat` 重建 `AllSkins.json`（总面板 `362 → 361`，`Scene` 层 `41 → 40` 且全活跃） |
| **Board 内部合法保留 (9)** | `BoardRuntime.ts`、`BoardHost.ts`、`WarView.ts`、`FieldView.ts`、`TileMapView.ts`、`UnitMapView.ts`、`ActionPlannerView.ts`、`BwCursorView.ts`、`BwGridVisualEffectView.ts` | 均位于 `src/internalBoard.ts` 内，用于 Board 自身视图装配与坐标换算 | **原样保留**，不在 Legacy AST 守卫限制范围内 |
| **Core / Board 桥接与入口** | [BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts)<br>[BoardCameraBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts)<br>[PointerInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts)<br>[BoardHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/BoardHost.ts)<br>[StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts)<br>[index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html) | `IBoardFieldView` 缺图层显隐；`BoardCameraBridge` 缺独立悬停通道与 `stagePointToGrid`；`PointerInput` 缺清理监听；`BoardHost` 未同步悬停格；`index.html` 缺 `viewport-fit=cover`、`100dvh`、`overscroll-behavior: none` | 按第 3–5 节精确扩展与补齐 |

### 2.2 目标数据流、依赖拓扑与悬停同步时序图

```mermaid
flowchart TD
    subgraph Board["Board 层 (internalBoard.ts)"]
        PI["Helpers_PointerInput (addMousePositionClearedListener)"]
        BH["Stages_BoardHost (指针/相机/Resize 同步悬停格)"]
        FV["Fields_FieldView (4 组图层显隐实现)"]
        MPH["Stages_MapPreviewHost (Hud1 全屏交互式预览)"]
    end

    subgraph Core["Core 层 (internal.ts)"]
        BVF["UiBridges_BoardViewFactory (IBoardFieldView +8 方法)"]
        BCB["UiBridges_BoardCameraBridge (相机通道 + 独立 2 态悬停通道 + stagePointToGrid)"]
        BVT["Geometries_Utils_BoardViewTransform"]
        MPB["UiBridges_MapPreviewBridge"]
        MTR["VisualAssets_MapThumbnailRenderer (Canvas2D 静态缩略图)"]
    end

    subgraph Legacy["Legacy 面板 (zero asConcrete*)"]
        BTP["BwBoardTransformPanel"]
        DPP["BwDamagePreviewPanel (zero Stages_*)"]
        MVP["MeVisibilityPanel"]
        STP["SpwTopPanel"]
        MTP["MeTopPanel (zero EnterFrame 轮询)"]
    end

    subgraph FutureReact["未来 React UI"]
        RCARD["列表/卡片 img (缩略图)"]
        RHUD["战局/编辑器 HUD 订阅"]
    end

    PI -->|"PointerGlobalMove / Cleared"| BH
    BH -->|"stagePointToGrid / setHoveredGridIndex"| BCB
    FV -.->|"实现"| BVF
    BCB --> BTP
    BCB --> DPP
    BCB -->|"subscribeHoverChanged"| MTP
    BVF --> MVP
    BVT --> STP
    BCB -.-> RHUD
    MPB --> MPH
    MTR -.-> RCARD
    MPB -.-> RCARD
```

```mermaid
sequenceDiagram
    participant P as "Helpers_PointerInput / Stage"
    participant H as "Stages_BoardHost"
    participant B as "UiBridges_BoardCameraBridge"
    participant M as "MeTopPanel / 未来 React HUD"

    Note over H,B: 挂载战局时立即按当前 PC 鼠标坐标同步一次悬停格
    P->>H: PointerGlobalMove(stageX, stageY)
    H->>B: stagePointToGrid(stageX, stageY)
    B-->>H: GridIndex(3, 5) 或 null (出图界)
    H->>B: setHoveredGridIndex(gridIndex)
    alt 格坐标发生变化 (x/y 或 null 状态不同)
        B->>B: 克隆 GridIndex + 递增 revision + 冻结快照
        B->>M: notify hoverListeners (不触发 cameraListeners)
        M->>M: 刷新 _labelMouseHover (null 则隐藏)
    else 同格内移动
        B-->>H: 返回原快照引用 (零通知)
    end

    Note over P,H: 鼠标静止但相机平移/缩放/旋转/Resize
    P->>H: ZoomableContentsMoved / TransformChanged / RESIZE
    H->>B: notifyCameraChanged()
    H->>H: 读取 getMouseStagePoint() 重算悬停格
    H->>B: setHoveredGridIndex(nextGridIndex)

    Note over P,H: pointerleave / blur / GameHidden / InputGate 阻塞
    P->>H: MousePositionCleared
    H->>B: setHoveredGridIndex(null)
    B->>M: 隐藏悬停标签 (防地图贴边卡死)
```

---

## 3. 改造项 1：接口提升与 5 个业务面板 + 废弃 `BwWarPanel` 跨仓清零

### 3.1 [BoardViewFactory.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardViewFactory.ts)（Core）
在 `IBoardFieldView` 新增 8 个方法（严格匹配 [FieldView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/fields/FieldView.ts#L105-L131) 既有签名，**`FieldView.ts` 零代码改动**；**`IBoardWarView` 保持不变**）：

```ts
export interface IBoardFieldView {
    init(field: Fields_Field.Field): void;
    fastInit(field: Fields_Field.Field): void;
    startRunning(): void;
    stopRunning(): void;
    dispose(): void;
    setUnitsVisible(visible: boolean): void;
    getUnitsVisible(): boolean;
    setTileObjectsVisible(visible: boolean): void;
    getTileObjectsVisible(): boolean;
    setTileBasesVisible(visible: boolean): void;
    getTileBasesVisible(): boolean;
    setTileDecorationsVisible(visible: boolean): void;
    getTileDecorationsVisible(): boolean;
}
```

### 3.2 [BwBoardTransformPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwBoardTransformPanel.ts)（Legacy）
- 移除 `Stages_BoardRuntime` 导入，改为导入 `UiBridges_BoardCameraBridge`。
- 5 个按钮回调保留既有 `war` / `war.getIsExecutingAction()` / `war.getActionPlanner()?.checkIsStateRequesting()` 守卫与 `FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow)` 提示，分别直接调用：
  - `_onTouchedBtnReset()` → `UiBridges_BoardCameraBridge.resetBoardViewTransform();`
  - `_onTouchedBtnRotate1()` → `UiBridges_BoardCameraBridge.rotateClockwise90();`
  - `_onTouchedBtnRotate2()` → `UiBridges_BoardCameraBridge.rotateCounterClockwise90();`
  - `_onTouchedBtnFlipH()` → `UiBridges_BoardCameraBridge.flipHorizontal();`
  - `_onTouchedBtnFipV()` → `UiBridges_BoardCameraBridge.flipVertical();`

### 3.3 [SpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwTopPanel.ts#L205-L225)（Legacy）
- 移除 `Stages_BoardRuntime` 导入，新增 `Geometries_Utils_BoardViewTransform` 导入。
- L217–219 改为：
  ```ts
  const warView = war.getView();
  if (warView != null) {
      Geometries_Utils_BoardViewTransform.saveBoardViewTransformId(war, warView.getBoardViewTransformId());
  }
  ```
- **严格边界**：仅消除 `asConcreteWarView`，绝不提前搬移 `_onNotifyMsgSpmCreateSfw` 的 `setSaveSlotIndex` / `setSaveSlotExtraData` 副作用（留归 `0E-3`）。

### 3.4 [MeVisibilityPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeVisibilityPanel.ts#L90-L93)（Legacy）
- 移除 `Stages_BoardRuntime` 与 `type Fields_FieldView` 导入，新增 `type UiBridges_BoardViewFactory` 导入。
- `_getFieldView()` 简化为：
  ```ts
  private _getFieldView(): UiBridges_BoardViewFactory.IBoardFieldView | undefined {
      return this._getWar().getField().getView();
  }
  ```
- 其余 4 组点击回调与图标刷新代码零改动。

### 3.5 [BwDamagePreviewPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts#L474-L505)（Legacy）
- 移除 `Stages_BoardRuntime`、`Stages_StageManager`、`Graphics_Utils` 导入以及 L32–33 本地 `getGridWidth` / `getGridHeight`，新增 `UiBridges_BoardCameraBridge` 导入。
- `_updatePosition()` 改写为（对齐 [BwUnitActionsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwUnitActionsPanel.ts#L161-L180) 风格，**严格保留允许超出屏幕上沿的既有行为**）：
  ```ts
  private _updatePosition(): void {
      const war = this.getOpenData()?.war;
      if (war == null) {
          return;
      }

      const gridIndex = war.getCursor()?.getGridIndex();
      if (gridIndex == null) {
          return;
      }

      const gridRect = UiBridges_BoardCameraBridge.gridToStageRect(gridIndex);
      if (gridRect == null) {
          return;
      }

      const { stageWidth, stageHeight } = UiBridges_BoardCameraBridge.getCameraSnapshot();
      const group       = this._group;
      const groupWidth  = group.getUnscaledWidth();
      const groupHeight = group.getUnscaledHeight();
      const anchorX     = gridRect.x + gridRect.width / 2;
      const anchorY     = gridRect.y;

      group.setX(Math.max(0, Math.min(anchorX - groupWidth / 2, stageWidth - groupWidth)));
      // 原本设计为预览框永远位于画面内，但有玩家反馈会导致操作阻挡，因此改成可以超出屏幕上沿
      // group.setY(Math.max(40, Math.min(anchorY - groupHeight, stageHeight - groupHeight)));
      group.setY(Math.max(-(groupHeight - 40), Math.min(anchorY - groupHeight, stageHeight - groupHeight)));
  }
  ```

### 3.6 废弃 `BwWarPanel` 跨仓清理
1. **`TinyWarsExternals`**：
   - 删除 `utils/UiSkinGenerator/resource/skins/baseWar/BwWarPanel.exml`。
   - 切换至 `d:\Project\TinyWars\TinyWarsExternals\utils\UiSkinGenerator` 执行 `& $env:ComSpec /c publish.bat` 重新生成 `../TinyWarsClientInVite/src/assets/resource/AllSkins.json`（**严禁手改 `AllSkins.json`**；生成后核验 JSON diff 仅减少 `"baseWar/BwWarPanel.exml"` 1 个键）。
2. **`TinyWarsClientInVite`**：
   - 删除 `src/baseWar/view/BwWarPanel.ts`。
   - 从 [internalLegacy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalLegacy.ts#L46) 移除 `export * as BaseWar_View_BwWarPanel from "./baseWar/view/BwWarPanel.ts";`。
   - 从 [Dict.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Dict.ts) 移除 L38 导入、L412 类型声明与 L1045–1051 字典项（总面板数 `362 → 361`，`Scene` 层面板数 `41 → 40` 且全部活跃）。
   - 更新 [scene-navigation-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/scene-navigation-boundary.test.mjs#L87)：移除 `.filter(name => name !== 'BwWarPanel')`，仍精确断言 `active.length === 40`。

---

## 4. 改造项 2：`BoardCameraBridge` 独立 2 态悬停通道、`PointerInput`/`BoardHost` 接线与 `MeTopPanel` 去轮询

### 4.1 [BoardCameraBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/BoardCameraBridge.ts)（Core）
1. **抽取公共纯投影 API `stagePointToGrid`**：
   ```ts
   export function stagePointToGrid(
       stageX : number,
       stageY : number,
   ): AuxiliaryTypes_GridIndex.GridIndex | null {
       const adapter = _adapter;
       if ((adapter == null) || (!adapter.isReady()) || (!Number.isFinite(stageX)) || (!Number.isFinite(stageY))) {
           return null;
       }

       const mapSize  = adapter.getMapSize();
       const gridSize = adapter.getGridSize();
       if ((mapSize == null)
           || (!_isPositiveFinite(mapSize.getWidth()))
           || (!_isPositiveFinite(mapSize.getHeight()))
           || (!_isPositiveFinite(gridSize.width))
           || (!_isPositiveFinite(gridSize.height))
       ) {
           return null;
       }

       const localPoint = adapter.stageToLocalPoint({ x : stageX, y : stageY });
       if (!_isValidPoint(localPoint)) {
           return null;
       }

       const vx            = Math.floor(localPoint.x / gridSize.width);
       const vy            = Math.floor(localPoint.y / gridSize.height);
       const transformId   = adapter.getBoardViewTransformId();
       const visualMapSize = Geometries_Utils_BoardViewTransform.getVisualMapSize(mapSize, transformId);
       if ((vx < 0) || (vy < 0) || (vx >= visualMapSize.getWidth()) || (vy >= visualMapSize.getHeight())) {
           return null;
       }

       return Geometries_Utils_BoardViewTransform.getLogicalGridIndex(
           new AuxiliaryTypes_GridIndex.GridIndex(vx, vy),
           mapSize,
           transformId,
       );
   }
   ```
   - 既有 `viewportToGrid(clientX, clientY)` 简化为调用 `viewportPointToStage(clientX, clientY)` + `stagePointToGrid(stagePoint.x, stagePoint.y)`，消除重复数学公式。

2. **独立 2 态悬停格订阅通道（严格独立于 `BoardCameraSnapshot` 与 `_listeners`）**：
   ```ts
   export interface BoardHoverSnapshot {
       readonly gridIndex : AuxiliaryTypes_GridIndex.GridIndex | null;
       readonly revision  : number;
   }

   export type HoverChangedListener = (snapshot: BoardHoverSnapshot) => void;

   const _EMPTY_HOVER_SNAPSHOT: BoardHoverSnapshot = Object.freeze({
       gridIndex : null,
       revision  : 0,
   });

   let _hoverSnapshot      : BoardHoverSnapshot = _EMPTY_HOVER_SNAPSHOT;
   const _hoverListeners   = new Set<HoverChangedListener>();

   export function getHoverSnapshot(): BoardHoverSnapshot {
       return _hoverSnapshot;
   }

   export function subscribeHoverChanged(listener: HoverChangedListener): () => void {
       _hoverListeners.add(listener);

       let isUnsubscribed = false;
       return () => {
           if (isUnsubscribed) {
               return;
           }
           isUnsubscribed = true;
           _hoverListeners.delete(listener);
       };
   }

   export function setHoveredGridIndex(
       gridIndex: AuxiliaryTypes_GridIndex.GridIndex | null,
   ): BoardHoverSnapshot {
       const prev = _hoverSnapshot.gridIndex;
       if ((prev == null) && (gridIndex == null)) {
           return _hoverSnapshot;
       }
       if ((prev != null) && (gridIndex != null) && prev.checkIsEqual(gridIndex)) {
           return _hoverSnapshot;
       }

       const clonedGrid = gridIndex != null
           ? Object.freeze(new AuxiliaryTypes_GridIndex.GridIndex(gridIndex.getX(), gridIndex.getY()))
           : null;
       const next = Object.freeze({
           gridIndex : clonedGrid,
           revision  : _hoverSnapshot.revision + 1,
       });
       _hoverSnapshot = next;

       for (const listener of Array.from(_hoverListeners)) {
           if (_hoverListeners.has(listener)) {
               listener(next);
           }
       }
       return next;
   }
   ```
   - *(注：`Object.freeze(new GridIndex(...))` 仅防外部修改坐标属性；若 `GridIndex` 内部有延迟缓存或方法要求实例非冻结，也可直接存独立新实例 `new AuxiliaryTypes_GridIndex.GridIndex(x, y)` 并在实施单测中验证 `getX()`/`getY()`/`checkIsEqual()`。)*
   - **生命周期联动**：`bindAdapter(null)` 时自动调用 `setHoveredGridIndex(null)`；`resetForTest()` 将 `_hoverSnapshot` 重置为 `_EMPTY_HOVER_SNAPSHOT` 并清空 `_hoverListeners`。

### 4.2 [PointerInput.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/PointerInput.ts)（Board）
- 新增 Board 内部轻量清理回调（**不污染 Core `Notifications_Mapping`**）：
  ```ts
  export type MousePositionClearedListener = () => void;

  const _mousePositionClearedListeners = new Set<MousePositionClearedListener>();

  export function addMousePositionClearedListener(
      listener: MousePositionClearedListener,
  ): () => void {
      _mousePositionClearedListeners.add(listener);

      let isRemoved = false;
      return () => {
          if (isRemoved) {
              return;
          }
          isRemoved = true;
          _mousePositionClearedListeners.delete(listener);
      };
  }

  function _clearMousePos(): void {
      const hadPos = (_mouseX != null) || (_mouseY != null);
      _mouseX = undefined;
      _mouseY = undefined;
      if (!hadPos) {
          return;
      }
      for (const listener of Array.from(_mousePositionClearedListeners)) {
          if (_mousePositionClearedListeners.has(listener)) {
              listener();
          }
      }
  }
  ```
- 在 `onCanvasPointerLeave`（原 L504–505）与 `cancelAllActivePointers()`（原 L670–671；同时覆盖 `window.blur`、`GameHidden`、`InputGate` 阻塞与 `disable()`）改调 `_clearMousePos()`。
- 在 `resetForTest()` 中清空 `_mousePositionClearedListeners.clear()`。

### 4.3 [BoardHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/BoardHost.ts)（Board）
- 扩展 `BoardHostRuntimeAdapter` 可选钩子（兼容既有单测 stub，默认实现直连真实运行时）：
  ```ts
  isPc?                            : () => boolean;
  getMouseStagePoint?              : () => { x: number; y: number } | null;
  addPointerMoveListener?          : (callback: (stageX: number, stageY: number) => void) => () => void;
  addMousePositionClearedListener? : (callback: () => void) => () => void;
  ```
  - 默认值：
    - `isPc` → `() => Helpers_Compatibility.isPc`
    - `getMouseStagePoint` → 读取 `Helpers_PointerInput.getMouseX()` / `getMouseY()`，任一为 `null`/`undefined` 则返回 `null`
    - `addPointerMoveListener` → 订阅 `Notifications_Dispatcher.addEventListener("PointerGlobalMove", data => callback(data.stageX, data.stageY))`
    - `addMousePositionClearedListener` → `Helpers_PointerInput.addMousePositionClearedListener(callback)`
- 新增同步函数：
  ```ts
  function _syncHoveredGridFromStagePoint(stageX: number, stageY: number): void {
      const isPc = _runtimeAdapter.isPc?.() ?? Helpers_Compatibility.isPc;
      if ((!isPc) || (_mountedWar == null) || (_mountedWarView == null)) {
          UiBridges_BoardCameraBridge.setHoveredGridIndex(null);
          return;
      }
      UiBridges_BoardCameraBridge.setHoveredGridIndex(
          UiBridges_BoardCameraBridge.stagePointToGrid(stageX, stageY),
      );
  }

  function _syncHoveredGridFromCurrentMouse(): void {
      const isPc = _runtimeAdapter.isPc?.() ?? Helpers_Compatibility.isPc;
      if ((!isPc) || (_mountedWar == null) || (_mountedWarView == null)) {
          UiBridges_BoardCameraBridge.setHoveredGridIndex(null);
          return;
      }
      const point = _runtimeAdapter.getMouseStagePoint?.() ?? null;
      if (point == null) {
          UiBridges_BoardCameraBridge.setHoveredGridIndex(null);
          return;
      }
      UiBridges_BoardCameraBridge.setHoveredGridIndex(
          UiBridges_BoardCameraBridge.stagePointToGrid(point.x, point.y),
      );
  }
  ```
- **5 处触发时机全覆盖**：
  1. `_mountWarAsync()` 挂载完成并挂接监听后立即调用 `_syncHoveredGridFromCurrentMouse()`；
  2. `addPointerMoveListener` 回调调用 `_syncHoveredGridFromStagePoint(stageX, stageY)`；
  3. `addMousePositionClearedListener` 回调调用 `UiBridges_BoardCameraBridge.setHoveredGridIndex(null)`；
  4. `_onStageResize()` 与 `_onCameraSignal()` 在 `notifyCameraChanged()` 之后调用 `_syncHoveredGridFromCurrentMouse()`；
  5. `_unmountCurrentView()` 解绑全部监听后调用 `UiBridges_BoardCameraBridge.setHoveredGridIndex(null)`。
- 注意在 `_attachCameraListeners()` / `_detachCameraListeners()` 中统一管理新增两个监听的挂载与幂等卸载。

### 4.4 [MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts)（Legacy）
- 移除 `this.getEventAgent().addAutoEnterFrameListener(this._onEnterFrame, this);`（L174）与 `_onEnterFrame()` 方法（L375–406）。
- 移除 `Stages_BoardRuntime`、`Helpers_PointerInput`、`AuxiliaryTypes_GridIndex` 导入（已核实 L13 与 L397 为全文件唯一引用），新增 `UiBridges_BoardCameraBridge` 导入。
- 新增订阅管理：
  ```ts
  private _unsubscribeHover: (() => void) | null = null;

  private _subscribeHover(): void {
      this._clearHoverSubscription();
      this._unsubscribeHover = UiBridges_BoardCameraBridge.subscribeHoverChanged(() => {
          this._updateLabelMouseHover();
      });
  }
  private _clearHoverSubscription(): void {
      const unsubscribe = this._unsubscribeHover;
      this._unsubscribeHover = null;
      unsubscribe?.();
  }
  ```
  - 在 `_doApplyOpenData()` 中调用 `this._subscribeHover()`，在 `_onClosed()` 中调用 `this._clearHoverSubscription()`。
- 新增 `_updateLabelMouseHover()`（简化 2 态：离开画布与出图界统一隐藏标签）：
  ```ts
  private _updateLabelMouseHover(): void {
      const label = this._labelMouseHover;
      if (!Helpers_Compatibility.isPc) {
          label.setIsVisible(false);
          return;
      }

      const gridIndex = UiBridges_BoardCameraBridge.getHoverSnapshot().gridIndex;
      if (gridIndex == null) {
          label.setIsVisible(false);
          return;
      }

      const tileMap = this._getWar().getTileMap();
      if (!gridIndex.checkIsInsideMap(tileMap.getMapSize())) {
          label.setIsVisible(false);
          return;
      }

      const locationIdArray  = tileMap.getTile(gridIndex).getLocationIdList(true);
      const textForGridIndex = `x${gridIndex.getX()} y${gridIndex.getY()}`;
      const textForLocation  = locationIdArray.length ? locationIdArray.join(` `) : `--`;
      label.setIsVisible(true);
      label.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B1112)}: ${textForGridIndex}, ${Lang_Utils.getText(Lang_TextType.TextType.Location)}: ${textForLocation}`);
  }
  ```
- 在 `_updateView()`（L690）、`_updateComponentsForLanguage()`（L712，覆盖 `LanguageChanged`）与 `_onNotifyBwTileLocationFlatSet()`（L336）中同步调用 `this._updateLabelMouseHover()`。

---

## 5. 改造项 3：`index.html` 移动端视口补齐与嵌入式地图预览方案 A ADR

### 5.1 [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html) 精确改动
- L7–8 `<meta name="viewport">` 补充 `viewport-fit=cover`：
  ```html
  <meta name="viewport"
    content="width=device-width,initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
  ```
- L28–34 `html, body` 保留 `height: 100%;` 回退并追加 `height: 100dvh;` 与 `overscroll-behavior: none;`：
  ```css
  html,
  body {
    background: #000000;
    padding: 0;
    border: 0;
    margin: 0;
    height: 100%;
    height: 100dvh;
    overscroll-behavior: none;
  }
  ```
- **显式保护约束**：严禁改动 `<title>TinyWars</title>`、`window.CLIENT_VERSION = "DEVELOP";`、`window.GAME_VERSION = "Legacy";`（保护 [utils/publisher/index.js](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js#L18-L21) 正则替换），以及全部 `DOM_IDS` / `DOM_Z_INDEX`。

### 5.2 ADR：嵌入式地图预览方案 A（正式架构决策记录）

- **状态**：已接受（2026-12-28）。
- **背景**：当前共有 **10 个** Legacy 面板内嵌 `IUiZoomableMap`（底层均复用 [CommonMapView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonMapView.ts)）：`CommonChooseSingleMapEditorSlotPanel`、`CommonChooseSingleNormalMapIdPanel`、`CommonChooseSingleSpmSaveSlotPanel`、`CommonShowMapPanel`、`CcrCreateMapListPanel`、`MailPanel`、`MmReviewListPanel`、`McrCreateMapListPanel`、`RlwCampPanel`、`ScrCreateMapListPanel`。在 React + Tailwind 架构下，若在 DOM 列表/卡片内嵌套多个 Egret Canvas 或用主 Canvas 穿透裁剪对齐滚动容器，会引发 WebGL 上下文数量超限、DOM/Canvas 滚动裁剪撕裂与触摸手势冲突。
- **正式决策（方案 A：静态缩略图 + 全屏交互式预览双轨）**：
  1. **卡片/列表内嵌静态预览**：统一调用 Core 层 [MapThumbnailRenderer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/visualAssets/MapThumbnailRenderer.ts)（Canvas2D/`OffscreenCanvas` 离屏渲染、LRU `128` 条目缓存、单飞去重、`objectURL` 托管），React 侧以 `<img src={result.url}>` 展示，零 WebGL 上下文开销、天然跟随 DOM 滚动与圆角裁剪。
  2. **点击缩放/平移/旋转交互预览**：统一经 Core 层 [MapPreviewBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/MapPreviewBridge.ts) 唤起全屏 Egret [MapPreviewHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/MapPreviewHost.ts)（复用唯一常驻 WebGL Canvas 的 `Hud1` 层，配合 `safeAreaInsets` 留出 React 顶栏/底栏操作区）。
  3. **过渡期兼容**：10 个旧 Legacy `IUiZoomableMap` 面板保持原样不动，随对应业务页面迁移至 React 时自然退场。
- **`CommonMapView` vs `MapThumbnailRenderer` 实测对等性核对表**：

| 维度 | `CommonMapView.ts`（Egret） | `MapThumbnailRenderer.ts`（Core Canvas2D） | 差异说明 |
|---|---|---|---|
| 图层顺序 | `base → decoration → gridBorder → object → sea/ground/air units` | `base → decoration → gridBorder → object → sea/ground/air units` | 完全一致 |
| 排序与装载单位 | 对象与单位按 `(visualY, visualX)` 排序；隐藏 `loaderUnitId != null` 单位并标 `hasLoadedUnits` | 完全一致 | 完全一致 |
| 数据源 | `MapRawData` + `SerialWar`（含 `Sfw`/`Mfw` 初始战局、`Caw`/`Rlw` 版本校验、`NormalMap`） | 完全一致 | 完全一致 |
| 旋转/翻转与换色 | 8 种 `BoardViewTransformId` + `overridingPlayers` | 完全一致 | 完全一致 |
| 战争迷雾 / 网格标记 / 位置编号 | **不渲染** | **不渲染** | 完全一致（不凭空扩新特性） |
| 网格线默认开关 | 读取 `Users_Model.getSelfSettingsIsShowGridBorder()` | `options.showGridBorder` 默认 `false` | React 调用方按需透传即可 |

- **真机验收约定**：Phase 4 在真实 Chrome 实测 `MapThumbnailRenderer`（`res01`/`res02` + 旋转翻转 + DPR + LRU 淘汰与 `clearCache()` `objectURL` 释放）并与 `CommonMapView` 视觉对比；**仅修复实测发现的缺陷**，不扩展新渲染能力。

---

## 6. 受影响既有测试、新增测试与关键坑点预警

### 6.1 受影响既有测试清单

| 测试文件 | 调整要点 |
|---|---|
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | 新增 TypeScript AST 静态守卫：扫描 `src/internalLegacy.ts` 所属全部模块（排除 `internalBoard.ts`），断言零 `Stages_BoardRuntime.asConcrete*` 引用（**零白名单**），并补充合成负例验证守卫生效 |
| [tests/scene-navigation-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/scene-navigation-boundary.test.mjs#L87) | 移除 `.filter(name => name !== 'BwWarPanel')`，确认 `Dict.ts` 中 `40` 个 `Scene` 面板全部活跃 |
| [tests/board-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-host.test.mjs#L111) | 模拟 `UiBridges_BoardCameraBridge` 补 `setHoveredGridIndex: () => {}` 与 `stagePointToGrid: () => null`；新增悬停格同步（挂载初值 / `PointerGlobalMove` / `MousePositionCleared` / 相机变化重算 / 非 PC 清零 / 卸载清零）单测；保留 L196 `LegacyScenePanelSync` 断言 |
| [tests/board-camera-bridge.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-camera-bridge.test.mjs) | 补充 `stagePointToGrid` 8 变换往返与越界/未就绪返回 `null`、`getHoverSnapshot`/`subscribeHoverChanged`/`setHoveredGridIndex` 2 态去重/引用稳定/防外部篡改/`bindAdapter(null)` 自动清零/不触发 `subscribeCameraChanged`、`BwDamagePreviewPanel._updatePosition` 投影与裁剪（含允许超出上沿）、以及 `BoardHost` 悬停联动集成用例 |
| [tests/board-view-factory.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-view-factory.test.mjs#L35) | 核验 `createFieldView` stub 与 `IBoardFieldView` 8 个可见性方法转发至真实 `FieldView` 实例（并确认 `FieldView` 实例完整满足新契约） |
| [tests/pointer-input.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/pointer-input.test.mjs) | 新增 `addMousePositionClearedListener` 在 `pointerleave`、`window.blur`、`GameHidden`、`InputGate` 阻塞时触发、无位置时不误触、取消订阅幂等与 `resetForTest()` 清理用例 |
| `tests/panel-open-data-map.test.mjs`、`tests/internal-modules.test.mjs` | 核验删除 `BwWarPanel` 后全部直接通过（`internalLegacy.ts` 与 `Dict.ts` 无悬空引用） |

### 6.2 关键坑点提前预警（6 条）
1. **地图贴边快速移出画布导致悬停格卡死**：必须接入 `PointerInput.addMousePositionClearedListener`（覆盖 `pointerleave`、`blur`、`GameHidden`、`InputGate` 与 `disable()`），绝不可只听 `PointerGlobalMove`。
2. **相机移动而鼠标静止时悬停格过时**：滚轮缩放、触摸/WASD 拖拽、旋转翻转与窗口 Resize 后，`BoardHost` 必须利用当前 `getMouseStagePoint()` 立即重算并刷新悬停格。
3. **`tests/board-host.test.mjs:111` 隔离 mock 缺少新方法**：`BoardHost` 新增调用 `BoardCameraBridge.setHoveredGridIndex` / `stagePointToGrid` 后，必须同步补齐该 mock，否则既有单测报错。
4. **`BwDamagePreviewPanel` 上沿允许出屏**：原有刻意设计为 `Math.max(-(groupHeight - 40), ...)` 以免遮挡攻击格；迁移至 `BoardCameraBridge.gridToStageRect` 时**严禁误改为 `Math.max(40, ...)`**。
5. **跨仓清理 `BwWarPanel.exml` 严禁手改 `AllSkins.json`**：必须删除 `../TinyWarsExternals/utils/UiSkinGenerator/resource/skins/baseWar/BwWarPanel.exml` 后从 `UiSkinGenerator/` 目录执行 `& $env:ComSpec /c publish.bat` 重建 `AllSkins.json`，并校验 diff 仅减少 `"baseWar/BwWarPanel.exml"` 1 个键。
6. **奇数视口下 `"viewport"` 模式的偶化亚像素偏移**：[StageManager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/StageManager.ts#L211-L218) 的 `reviseStageDisplaySize` 会将 `1281×721` 偶化为 `1282×722`，[Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2224-L2227) 据此设置 `canvas.style.left = "-0.5px"` / `canvas.style.top = "-0.5px"`。Chrome 实测必须重点验证 `getBoundingClientRect()` 含 `-0.5px` 偏移时 `gridToViewportRect` ↔ `viewportToGrid` 及 `WebTouchHandler.getLocation` 的像素精度（如有偏差则现场修复并补回归测试）。

---

## 7. 分阶段实施清单与全量验收方案

### Phase 1：Core / Board 接口提升与悬停事件通道
1. 修改 `src/uiBridges/BoardViewFactory.ts`（`IBoardFieldView` 新增 4 组图层显隐方法）。
2. 修改 `src/uiBridges/BoardCameraBridge.ts`（新增 `stagePointToGrid` 公共投影并重构 `viewportToGrid` 复用；新增独立 2 态悬停快照与订阅通道及 `bindAdapter(null)` / `resetForTest` 清理）。
3. 修改 `src/helpers/PointerInput.ts`（新增 `addMousePositionClearedListener` 与 `_clearMousePos`）。
4. 修改 `src/stages/BoardHost.ts`（扩展可选适配钩子并完成 5 处触发时机的悬停格同步接线）。

### Phase 2：5 个业务面板清零、跨仓删除 `BwWarPanel` 与 `index.html` 视口补齐
1. 修改 `src/baseWar/view/BwBoardTransformPanel.ts`、`src/singlePlayerWar/view/SpwTopPanel.ts`、`src/mapEditors/views/MeVisibilityPanel.ts`、`src/baseWar/view/BwDamagePreviewPanel.ts`、`src/mapEditors/views/MeTopPanel.ts`。
2. 跨仓清理废弃 `BwWarPanel`：删除 `../TinyWarsExternals/utils/UiSkinGenerator/resource/skins/baseWar/BwWarPanel.exml` 并执行 `& $env:ComSpec /c publish.bat`；删除 `src/baseWar/view/BwWarPanel.ts`，清理 `src/internalLegacy.ts:46` 与 `src/gamePanels/Dict.ts`（L38/L412/L1045–1051）。
3. 修改 `index.html`（补充 `viewport-fit=cover`、`height: 100dvh;`、`overscroll-behavior: none;`）。

### Phase 3：单测升级、零白名单 AST 守卫与静态构建校验
1. 更新 `tests/infra-egret-boundary.test.mjs`、`tests/scene-navigation-boundary.test.mjs`、`tests/board-host.test.mjs`、`tests/board-camera-bridge.test.mjs`、`tests/board-view-factory.test.mjs`、`tests/pointer-input.test.mjs`。
2. 执行全量静态校验与构建（PowerShell，目录 `d:\Project\TinyWars\TinyWarsClientInVite`）：
   ```powershell
   npm run check
   npm test
   npm run testEgretCircleRef
   npx eslint src/uiBridges/BoardViewFactory.ts src/uiBridges/BoardCameraBridge.ts src/helpers/PointerInput.ts src/stages/BoardHost.ts src/baseWar/view/BwBoardTransformPanel.ts src/singlePlayerWar/view/SpwTopPanel.ts src/mapEditors/views/MeVisibilityPanel.ts src/baseWar/view/BwDamagePreviewPanel.ts src/mapEditors/views/MeTopPanel.ts src/internalLegacy.ts src/gamePanels/Dict.ts
   npm run build
   ```
   *(若个别既有文件存在未触碰历史规则告警，核验本次改动行零新增错误与警告。)*

### Phase 4：真实 Chrome `"viewport"` 与 `MapThumbnailRenderer` 四场景 E2E 实测与结果记录
- 使用 `chrome-devtools-local` MCP + 本地 Vite + 本地 `Twgs.MainServer`（遵循 `tinywars-local-dev` 规范，**零生产 `window` 调试钩子**，测后清理测试标签页与后台守护进程）：
  1. **场景 1（桌面 `1280×720@1x`：战局变换 + 伤害预览锚定 + 编辑器悬停格无轮询）**：进入真实战局测试 `BwBoardTransformPanel` 全部 5 项变换与 `BwDamagePreviewPanel` 在顶边/中区/左右边界的锚定位置（确认上沿允许出屏未回退）；进入地图编辑器测试 `MeVisibilityPanel` 4 组图层显隐切换与 `MeTopPanel` 悬停格更新（覆盖移入格、同格移动不抖动、滚轮/平移/旋转后静止重算、`pointerleave` 与出图界隐藏、切语言与区域变动实时刷新）。
  2. **场景 2（奇数尺寸 `1281×721@1x` 切 `"viewport"` 模式精度验证）**：运行时切换 `Stages_StageManager.setScreenAdapterMode("viewport")`，检查 `stageWidth`/`stageHeight`（`1282×722`）、`canvas.style.left/top`（`-0.5px`）及 `getBoundingClientRect()`；抽样多格与全部 8 种 `BoardViewTransformId` 验证 `gridToViewportRect` ↔ `viewportToGrid` 往返误差与真实 `PointerEvent` 点选命中精度。
  3. **场景 3（移动高 DPR `390×844@2x` 切 `"viewport"` 模式 + `safeAreaInsets` 对齐）**：模拟移动竖屏 `390×844`、`devicePixelRatio = 2`，在 `"viewport"` 模式下设置非对称 `safeAreaInsets({ left, right, top, bottom, unit: "viewport" })`，验证战局棋盘 `focusGrid` 与全屏 `MapPreviewHost` 边界缩放/旋转居中、零裁剪偏移，并核查 `index.html` 的 `viewport-fit=cover`、`100dvh` 与 `overscroll-behavior: none` 生效情况。
  4. **场景 4（`MapThumbnailRenderer` 真机渲染与 `CommonMapView` 对等性实测）**：在浏览器中对同一地图分别使用 `VisualAssets_MapThumbnailRenderer` 与 `CommonMapView` 渲染对比（覆盖 `res01`/`res02`、`showUnits`、`showGridBorder`、旋转/翻转与 `maxWidth`/`maxHeight`），核验像素清晰无模糊/错位/跨域报错，并验证重复命中 LRU 缓存与 `clearCache()` 后 `objectURL` 正常释放。
- **缺陷闭环**：若场景 2/3/4 发现实测偏差，当场修复对应源码、补充最小回归单测并重跑受影响场景与全量静态校验；完成后在本节追加 **Phase 4 验收结果记录**。

### Phase 4 验收结果记录（2026-12-28）
- **Phase 4 代码核验结论**：全量静态校验、796 项单测与真机 Chrome 四场景 E2E 均一次性通过，**零新增代码缺陷**，无需额外源码或测试修改。
- **5 项全量校验结果**：
  - `npm run check`（`tsc --noEmit`）：**0** 错误；
  - `npm test`（`node --experimental-vm-modules --test tests/*.test.mjs`）：**796 / 796** 通过、**0** 失败（耗时 `150.89s`）；
  - `npm run testEgretCircleRef`：**7 / 7** 通过；
  - `npx eslint src/uiBridges/BoardViewFactory.ts src/uiBridges/BoardCameraBridge.ts src/helpers/PointerInput.ts src/stages/BoardHost.ts src/baseWar/view/BwBoardTransformPanel.ts src/singlePlayerWar/view/SpwTopPanel.ts src/mapEditors/views/MeVisibilityPanel.ts src/baseWar/view/BwDamagePreviewPanel.ts src/mapEditors/views/MeTopPanel.ts src/internalLegacy.ts src/gamePanels/Dict.ts`：**0** 错误、**0** 警告；
  - `npm run build`（`tsc && vite build`）：**8.18s** 构建成功（`index` / `board` / `legacy` / `core` 分包正常，3228 模块）。
- **真实 Chrome E2E 四场景验收结果**（`chrome-devtools-local` MCP + 本地 Vite `5173` + 本地 `Twgs.MainServer` `ws://127.0.0.1:4000` + MySQL `3306`；零生产 `window` 调试钩子；地图 `1` `20×15` 走内存 `SinglePlayerWar`/`MapEditorWar`，零 DB 存档写入）：
  1. **场景 1（桌面 `1280×720@1x`：`isPc === true`，战局变换 + 伤害预览锚定 + 编辑器图层显隐与无轮询悬停格）**：
     - **`BwBoardTransformPanel` 与 `SpwTopPanel`**：通过真实 `PointerEventType.Tap` 依次验证 5 个按钮，`transformId` 按 `0 → 1 → 0 → 3 → 7 (AntiTranspose) → 1 (Rotate90) → 0 (Identity) → 1 (Rotate90)` 精确切换（`expectedFlipH: 7`、`expectedFlipV: 1`）；`Geometries_Utils_BoardViewTransform.saveBoardViewTransformId(war, warView.getBoardViewTransformId())` 无异常执行；截图核验旋转后 `15×20` 棋盘清晰完整。
     - **`BwDamagePreviewPanel`**：在 `(9, 6)` / `(10, 6)` 放置内存 P1/P2 步兵（`hp: 100`、`fuel: 99`、`p1.setUserId(1)`）并通过真实点击触发面板（显示 `50 / 100` / `25 / 100`），`stage 960×540`、`group 150×60` 下 5 处探针均 **`errX = 0`、`errY = 0`**：`center` anchor `(480, 270)` → `(405, 210)`；`left_edge` anchor `(10, 270)` → `(0, 210)`；`right_edge` anchor `(950, 270)` → `(810, 210)`；`after_rotate_cw90`（`transformId: 1`）anchor `(432, 692)` → `(357, 480)`；`top_edge` anchor `(480, 10)` → **`(405, -20)`**（确认 `groupY < 0` 允许超出屏幕上沿的既有行为未回退，截图核验 `Take 25 / 100` 清晰可见且未遮挡目标格）。
     - **`MeVisibilityPanel`**：4 组图层（`base` / `dec` / `obj` / `unit`）经 `IBoardFieldView` 切换均由 `true → false` 并与面板勾选图标 `_img*` 严格一致；截图核验隐藏 `obj` 与 `unit` 生效，随后全部恢复 `true`。
     - **`MeTopPanel` 无轮询与悬停通道 8 项核验**：确认 `hasEventListener(Egret_Egret.Event.ENTER_FRAME) === false`、`_unsubscribeHover != null`。① 移入 `(5, 5)`：`hoverCount: 1`、`cameraCount: 0`（通道严格隔离），标签显示 `"Mouse Hovering: x5 y5, Location: --"`；② 同格内抖动 `(+2px, +1px)`：`hoverCount` 保持 `1`、`revision: 24`、`sameRef: true`（精确去重）；③ 移至 `(6, 5)`：`hoverCount: 2`、`cameraCount: 0`、`revision: 25`；④ 鼠标静止下放大平移 `-180px` 自动重算为 `x9 y5`，滚轮缩放（`cameraCount: 1`）与顺时针旋转 90°（`cameraCount: 3`、`hoverCount: 4`）自动重算为 `x8 y10`（均与 `stagePointToGrid` 一致）；⑤ `tile65.setHasLocationId(1, true/false, true)` 实时刷新 `"Location: 1"` / `"--"`（已截图核验）；⑥ 语言切换 `1 → 0 → 1` 实时刷新 `"鼠标悬停: x6 y5, 区域: 1"` 并还原英文；⑦ 画布内出图界 `(5, 5)px`：`gridIndex: null`、标签隐藏；⑧ `pointerleave` 清零 `mouseX/mouseY: null`、`gridIndex: null`、标签隐藏。
  2. **场景 2（奇数尺寸 `1281×721@1x` 切 `"viewport"` 模式精度验证）**：
     - 切换 `Stages_StageManager.setScreenAdapterMode("viewport")` 后实测 `stageWidth: 1282`、`stageHeight: 722`、`canvas.width: 1282`、`canvas.height: 722`、`canvas.style.left: "-0.5px"`、`canvas.style.top: "-0.5px"`、`getBoundingClientRect(): { left: -0.5, top: -0.5, width: 1282, height: 722 }`，`BoardCameraBridge` 快照对齐 `1282×722`。
     - 全部 8 种 `BoardViewTransformId` (`0..7`) × 6 个抽样格（`(0,0)`、`(19,0)`、`(0,14)`、`(19,14)`、`(10,7)`、`(3,11)`）× 5 点（中心 + 4 内缩角）共 **240** 次往返探针：**0** 不匹配，`maxStageViewportErr: 0`。
     - 跨 `Identity`、`Rotate90`、`FlipH`、`Rotate270` 共 **72** 次真实 `PointerEvent`（`pointerdown` + `pointerup`）中心/近边（`±2px`）点击命中探针：**0** 偏移错格，`WebTouchHandler.getLocation` 最大偏差 `0.40px`（`<= 0.5px` 取整误差）；截图核验光标精确落于 `Factory x17 y12`。
  3. **场景 3（移动高 DPR `390×844@2x` 重载启动切 `"viewport"` 模式 + 非对称 `safeAreaInsets` + `index.html` 验证）**：
     - 先启用 `390x844x2,mobile,touch` 仿真再重载页面，确认 `window.innerWidth: 390`、`innerHeight: 844`、`devicePixelRatio: 2`、`Egret_Sys.DisplayList.$canvasScaleFactor: 2`；切换 `"viewport"` 后 `stageWidth: 390`、`stageHeight: 844`、`canvas.width: 780`、`canvas.height: 1688`、`getBoundingClientRect(): { left: 0, top: 0, width: 390, height: 844 }`。
     - `index.html` 核验：`meta[name="viewport"]` 包含 `viewport-fit=cover`；`html, body` 样式生效 `height: 100dvh; overscroll-behavior: none;`；`computed overscrollBehavior === "none"`、`clientHeight === 844`、`body.height === 844`。
     - **战局棋盘 `focusGrid`**：设置 `safeAreaInsets({ left: 12, right: 24, top: 88, bottom: 132, unit: "viewport" })` 并放大至 `1.8×`；`focusGrid((10, 7), "center")` 误差 `errX: 2.84e-14`、`errY: 0`（精确对齐安全区中心 `(189, 400)`）；DPR=2 下 4 格往返 **0** 不匹配；`focusGrid((3, 2), "centralArea")` 稳定落入 `[12, 366] × [88, 712]`（`x: 12`、`y: 162.4`），已截图核验。
     - **全屏 `MapPreviewHost`**：`Identity` 渲染边界 `[12, 366] × [267.25, 532.75]`（`cx: 189`、`cy: 400`、`noClip: true`、`errCx: 0`、`errCy: 0`）；`Rotate90` 边界 `[12, 366] × [164, 636]`（`cx: 189`、`cy: 400`、`noClip: true`、`errCx: 0`、`errCy: 0`），两态均已截图核验；`flipHorizontal()` (`transformId: 6`)、`resetTransform()` (`0`) 及无显式 `safeAreaInsets` 时的桥接层热更新（`{10,30,60,100}` → `(185, 402)`、`{30,10,100,60}` → `(205, 442)`）与关闭清理均精确无误。
  4. **场景 4（`MapThumbnailRenderer` 真机渲染与 `CommonMapView` 对等性 + LRU / `clearCache()` 实测）**：
     - 尺寸矩阵：`res01` `[480, 384]`、`res02` `[960, 768]`、`Rotate90` `[360, 504]`、`Rotate180` `[480, 384]`、`FlipH` `[480, 384]`、`maxWidth: 320 / maxHeight: 240` `[300, 240]`、`scale: 2` `[960, 768]`、`renderWarDataThumbnail` 初始/当前战局均 `[480, 384]`。
     - 像素差异与无跨域污染：`showUnits: true/false` 差异 `182` 像素、`showGridBorder: true/false` 差异 `20775` 像素；`getImageData` 零 CORS / tainted-canvas 报错，四象限均非透明且含 `50+` 采样色。左右分屏截图对比 `CommonMapView` 与 `MapThumbnailRenderer`（`Identity` `res01`/`res02` 及 `Rotate90 + showGridBorder: true`），地形、建筑顶行溢出、道路/河流/管道、单位朝向与网格线完全一致。
     - LRU 缓存与 `objectURL` 释放：重复调用命中同一对象/URL 引用且 `size` 保持 `1`；PNG 文件头魔数 `[0x89, 0x50, 0x4E, 0x47]`；`setMaxCacheEntries(2)` 渲染 3 项后 `size === 2`，被淘汰项 `fetch` 失败（已 revoke），保留 2 项正常；`clearCache()` 后 `size === 0`，其余全部缓存项及此前命中项 `fetch` 均失败（已全部释放）。
- **控制台审计与清理确认**：156 条保留的 `error`/`warn` 日志中 **0** WebGL 错误、**0** 未捕获异常、**0** CORS/污染错误、**0** 缺失精灵警告（仅含启动时重定向前 `wss://ws_legacy.tinywars.online/` 握手失败日志及场景 4 验证 `revokeObjectURL` 时的 4 条预期 `net::ERR_FILE_NOT_FOUND`）。已关闭测试标签页 `19`（保留原标签页 `4`），停止本次启动的 `Twgs.MainServer` 守护进程并确认端口 `4000` 已释放（预存 MySQL `3306`、Vite `5173` 与调试 Chrome `9222` 保持原样）。未新增临时文件，未写入任何密码或 Token，未改动根 `README.md`，未执行 `git stage` / `git commit`。
