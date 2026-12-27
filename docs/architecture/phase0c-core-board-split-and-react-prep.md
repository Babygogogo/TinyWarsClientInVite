# Phase 0C：Core / Board Barrel 拆分、PanelOpenDataMap、AppEnv 与 React 工程预备设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前纯前端 **Phase 0C** 的全部设计与实施细节，包括：通过 `BoardViewFactory` 断开 Core→Board 全部 13 处依赖、拆分 `src/internal.ts` / `src/internalBoard.ts` / `src/internalLegacy.ts` 三层 Barrel 并接入棋盘按需懒加载、`DomHost` 与 `EgretHost` 解耦留在 Core、Core 层首批 59 个面板强类型 `PanelOpenDataMap` 与 `PanelOverrideRegistry` 编译期防漂移校验、`Helpers_AppEnv` 收口全部业务 `window.*` 全局变量，以及 `src/react/` 目录规范、ESLint 分区、Vite 三层分包与测试边界升级。  
> **对齐状态**：已于 2026-12-27 完成单仓代码审计并通过 `/grill-me` 确认全部 5 项设计决策，可直接进入实施。  
> **前置假设**：[phase0a-react-runtime-hardening.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0a-react-runtime-hardening.md)（Phase 0A）与 [phase0b-auth-session-reconnect.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0b-auth-session-reconnect.md)（Phase 0B）均已验收通过。

---

## 1. 背景、目标、已确认的 5 项关键决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端计划将除**战场棋盘**与**全屏交互式地图预览**外的全部 UI 重构为 **React + Tailwind**（不做 URL 路由），Egret 仅保留战场棋盘与地图预览渲染。  
在执行 `npm install react` 之前，Phase 0C 聚焦落地 3 项确定性高、纯前端单仓的基座工作（对应前期梳理的 Tier 1 第 1、3、4 项）：

1. **三层 Barrel 物理隔离与按需懒加载**：在 Core 与 Legacy 之间拆出 `src/internalBoard.ts`，断开 10 个核心战局 Model 对具体 View/Pool 的硬依赖及其他 3 处 Core→Board 依赖，建立 `Core ← Board ← Legacy` 单向依赖与 `ensureBoardLoaded()` 异步懒加载入口。
2. **Core 层首批强类型 `PanelOpenDataMap`**：为 `UiBridges_PanelOverrideRegistry` 建立强类型覆盖契约与 `GamePanels_Dict.ts` 编译期双向防漂移断言，确保未来 React 组件覆写旧面板时无需引用 Legacy 类型即可获得完整编译期校验。
3. **`Helpers_AppEnv` 全局变量收口与 React 工程预备**：将业务代码散落的 `window.*` 访问集中收口，预留脱离手动 Barrel 的 `src/react/` 目录规范与测试护栏，并预先配置 `eslint.config.ts` 分区与 `vite.config.ts` 三层分包验证。

### 1.2 已确认的 5 项关键决策（2026-12-27）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 三层 Barrel 结构与命名 | **保留 `internal.ts` 作为 Core Barrel** | 保留 `src/internal.ts`（~772 模块 + 新增 3 个 Core 模块），新增 `src/internalBoard.ts`（首行 `export * from "./internal.ts";` + 70 个棋盘/Egret/`Stages_*` 模块 + 新增 `Stages_BoardRuntime`），`src/internalLegacy.ts` 首行改为 `export * from "./internalBoard.ts";`。769+ 个 Core 模块与绝大多数纯 Core 单测零路径改动。 |
| 2 | Model→View 解耦、Board 懒加载与 `DomHost` 归属 | **Core `BoardViewFactory` + `ensureBoardLoaded` + `DomHost` 留 Core** | Core 新建 `UiBridges_BoardViewFactory`（定义 10 个最小 View 接口、`registerFactory`、`registerBoardLoader`、`ensureBoardLoaded`）；`Helpers_GameFlow` 5 个 `goto*War` 与 `UiBridges_MapPreviewBridge.open` 前接入 `await ensureBoardLoaded()`；Board 侧新建 `Stages_BoardRuntime` 统一注册工厂并安装 `BoardHost`/`MapPreviewHost`；`Stages_EgretHost` 自行同步 `activeRenderLeaseCount > 0` 到 `CanvasSurfaceBridge`，`Stages_DomHost` 仅订阅 `CanvasSurfaceBridge` 与 `MapPreviewBridge` 留在 Core。 |
| 3 | Core 层 `PanelOpenDataMap` 范围 | **分批强类型 + 编译期防漂移** | Core 新建 `UiBridges_PanelOpenDataMap`，首批覆盖 **59** 个高频面板（32 个 `AppUiBridge`/`WarUiBridge` 桥接面板 + 6 个认证面板 + 7 个大厅/广播面板 + 14 个战局常驻/核心 HUD 面板）；`PanelOverrideRegistry.registerOverride` 提供 `KnownPanelId` 强类型重载与未登记 ID 泛型兜底重载；`GamePanels_Dict.ts` 加编译期双向兼容断言防漂移。 |
| 4 | 收口 `window.*` 与发布脚本兼容 | **零改动 `index.html` 与 `publisher` + `Helpers_AppEnv`** | 保持 [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html) 与 [utils/publisher/index.js](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js) 原样不变；Core 新建 `Helpers_AppEnv` 收口 `CLIENT_VERSION`、`GAME_VERSION`、`TW_APK_INJECT` 读取与单测注入，替换全部业务调用点；`UiTextInput.ts` 改通过 `Stages_DomHost.getTextInputContainer()` 取容器；边界测试禁止业务代码直接读上述 `window.*`。 |
| 5 | React 目录、Barrel 约定与工程预备 | **预留 `src/react/` 脱离 Barrel + ESLint 分区 + Vite 分包** | `src/react/`（`.ts`/`.tsx`）免于登记任何 Barrel，内部走标准 ESM、调 Core 仅导入 `src/internal.ts`，测试护栏锁死零 `internalBoard.ts`/`internalLegacy.ts`/`Egret_*` 静态依赖；在 [eslint.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/eslint.config.ts) 预配 `src/react/**/*.{ts,tsx}` 规则分区；在 [vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts) 配置三层分包验证 `dist/assets/` 产物物理分离。`tsconfig.json` 的 `"jsx": "react-jsx"` 留到 `npm install react` 时开启。 |

### 1.3 显式非目标（Non-Goals）
以下事项均不属于 Phase 0C，**施工时严禁顺手改动**：
- 安装 `react` / `react-dom` / `tailwindcss` / `@vitejs/plugin-react` 或任何新增 npm 依赖；提前在 [tsconfig.json](file:///d:/Project/TinyWars/TinyWarsClientInVite/tsconfig.json) 开启 `"jsx": "react-jsx"`。
- 处理 `default.res.json`（4.62 MB）清单拆分（独立文档 2）或大厅红点聚合协议/`LobbyBadgeStore`（独立文档 3）。
- 修改 `CommonProto.proto`、`TinyWarsGameServerCs`、`TinyWarsExternals`、任何 `.exml` / `src/assets/resource/AllSkins.json`、`index.html`、`utils/publisher/index.js` 或根 `README.md`。
- 一次性搬迁全部 362 个旧面板的 `OpenData` 到 Core。
- 移除 `War` / `Field` / `TileMap` / `Tile` / `UnitMap` / `Unit` 的 `isNeedView` 构造模式或重写为纯事件挂载。
- 未获明确指令时执行 `git stage` / `git commit`。

---

## 2. 现状审计总览

| # | 改造域 | 核心文件与行号 | 现存问题 | 受影响既有测试 |
|---|--------|----------------|----------|----------------|
| 1 | 三层 Barrel 拆分与 Core→Board 解耦 | [internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts)（842 模块）<br>[internalLegacy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalLegacy.ts)<br>10 个 Model：`War.ts:9,39,86,102,676`、`Field.ts:6,21,33`、`TileMap.ts:12,33,37`、`Tile.ts:27,28,78,84,108`、`UnitMap.ts:6,30,34`、`Unit.ts:45,47,89,97,156`、`ActionPlanner.ts:2,85`、`BwCursor.ts:3,21`、`BwGridVisualEffect.ts:2,10`、`weathers/Manager.ts:7,21,25`<br>其他 3 处：`IActionPlannerView.ts:3`、`notifications/Mapping.ts:7,318`、`stages/DomHost.ts:2,50-51,122-123`、`units/UnitViewData.ts:15`（漏 `.ts` 后缀）<br>[EgretHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts)、[LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)、[GameFlow.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/GameFlow.ts)、[MapPreviewBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/MapPreviewBridge.ts) | 70 个 Egret/棋盘/`Stages_*`/`Ui_*` 模块与 772 个 Core 模块混在同一个 `internal.ts` 中，Core 内 13 个文件存在直接或类型级反向依赖；`DomHost` 因监听 `activeRenderLeaseCount` 耦合了 `EgretHost`；`goto*War` 与 `MapPreviewBridge.open` 缺少异步加载 Board 层的钩子；`UnitViewData.ts` 3 处导入缺少 `.ts` 扩展名。 | `tests/helpers/load-modules.mjs`<br>`tests/internal-modules.test.mjs`<br>`tests/infra-egret-boundary.test.mjs`<br>`tests/dom-host.test.mjs`<br>`tests/egret-host.test.mjs`<br>`tests/board-host.test.mjs`<br>13 个误用 `loadInternalModules` 的 Board 相关测试（见第 7 节）<br>2 个双战局测试 |
| 2 | 强类型 `PanelOpenDataMap` | [PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts)<br>[Dict.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Dict.ts)（362 个面板：72 个 `void`、290 个纯 Core `OpenData`、0 个引用 Legacy 命名空间） | `registerOverride<T = unknown>(panelId: string, ...)` 为弱类型，未来 React 覆写组件无法在不触碰 Legacy 的前提下获得 `OpenData` 编译期检查与防漂移校验。 | `tests/panel-override-registry.test.mjs` |
| 3 | `Helpers_AppEnv` 收口 `window.*` | Core 7 文件：`Logger.ts:17`、`gameVersions/Utils.ts:12`、`localData/Utils.ts:3,6`、`networks/Manager.ts:25,26`、`users/Model.ts:133,936`、`appSessions/AppCore.ts:182`、`appSessions/LocalSettingsController.ts:77`<br>Legacy 11 文件（见第 5.2 节） | 共 18 个业务文件直接读写 `window.CLIENT_VERSION`、`window.GAME_VERSION`、`window.TW_APK_INJECT`、`window.TEXT_INPUT_CONTAINER`（共 33 处访问点），缺少统一测试注入入口与静态禁令护栏。 | `tests/infra-egret-boundary.test.mjs` |
| 4 | `src/react/` 约定、ESLint 分区与 Vite 分包 | [eslint.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/eslint.config.ts)<br>[vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts)<br>[AGENTS.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/AGENTS.md) | `internal-modules.test.mjs` 要求 `src/` 下全部 `.ts` 必须登记进手动 Barrel；`eslint.config.ts` 未包含 `.tsx` 且强制全仓冒号对齐/`object-shorthand: "never"`；`vite.config.ts` 未配置三层分包验证。 | `tests/internal-modules.test.mjs`<br>`tests/infra-egret-boundary.test.mjs` |

### 2.1 目标依赖拓扑与按需懒加载架构图

```mermaid
flowchart TD
    Main["Main.ts (启动入口)"]
    React["src/react/** (未来 React/TSX, 免登记 Barrel)"]
    Core["src/internal.ts (Core Barrel: 772 + 3 模块, 零 Egret)"]
    Board["src/internalBoard.ts (Board Barrel: 70 + 1 模块)"]
    Legacy["src/internalLegacy.ts (Legacy Barrel: 362 面板)"]
    Factory["UiBridges_BoardViewFactory (10 接口 + ensureBoardLoaded)"]
    Runtime["Stages_BoardRuntime (注册工厂 + 安装 Host)"]

    Main -.->|"动态 import (过渡期)"| Legacy
    React -->|"静态导入 (仅 Core)"| Core
    React -.->|"动态 import (进入战局/预览)"| Board
    Core --> Factory
    Factory -.->|"ensureBoardLoaded()"| Board
    Board -->|"export * from internal.ts"| Core
    Board --> Runtime
    Runtime -->|"registerFactory()"| Factory
    Legacy -->|"export * from internalBoard.ts"| Board
```

---

## 3. 改造项 1：`BoardViewFactory`、解除 13 处 Core→Board 依赖与三层 Barrel 拆分

### 3.1 精确 Barrel 分区清单（842 → 772 Core + 70 Board）

**保留在 Core（`src/internal.ts`）的关键边界模块**：
- `Stages_DomHost`（L513，解耦 `EgretHost` 后留在 Core，供 React-First 启动壳控制 `#tw-ui-root` / `#tw-modal-root` / `#outLoadingLayer` / `#TextInputContainer`）
- `Tiles_TileViewData`（L530，纯数据快照，零 Egret 依赖）
- `Units_UnitViewData`（L624，纯数据快照，零 Egret 依赖；**顺手补齐第 15、17、18 行导入的 `.ts` 后缀**）
- `ActionPlanners_IActionPlannerView`（L43，移除 `Ui_Interfaces_IUiContainer` 后留在 Core）

**迁移至 `src/internalBoard.ts` 的全部 70 个模块**（首行固定 `export * from "./internal.ts";`，按原依赖顺序排列）：

| 类别 | 数量 | 模块列表（相对 `src/` 路径） |
|------|------|------------------------------|
| Egret 引擎 | 8 | `egret/Egret.ts`、`egret/Path.ts`、`egret/Lifecycle.ts`、`egret/Sys.ts`、`egret/Res.ts`、`egret/Web.ts`、`egret/Processor.ts`、`egret/LocalStorage.ts` |
| 资源与指针 | 2 | `ResManager.ts`、`helpers/PointerInput.ts` |
| 宿主层 (`Stages_*`) | 5 | `stages/Constants.ts`、`stages/StageManager.ts`、`stages/EgretHost.ts`、`stages/BoardHost.ts`、`stages/MapPreviewHost.ts` *(+ 新增 `stages/BoardRuntime.ts`)* |
| 棋盘/基础 UI (`Ui_*`) | 38 | `ui/components/`: `UiContainerBase.ts`、`UiContainer.ts`、`UiImage.ts`、`UiLabel.ts`、`UiLayer.ts`、`UiZoomableComponent.ts`、`UiZoomableMap.ts`<br>`ui/interfaces/`: `IUiComponent.ts`、`IUiContainer.ts`、`IUiContainerBase.ts`、`IUiEventAgent.ts`、`IUiImage.ts`、`IUiLabel.ts`、`IUiLayer.ts`、`IUiSizerInfo.ts`、`IUiSkinInfo.ts`、`IUiZoomableComponent.ts`、`IUiZoomableMap.ts`<br>`ui/types/`: `UiListener.ts`、`UiAabbParams.ts`、`UiCommonEventType.ts`、`UiComponentType.ts`、`UiHorizontalAlign.ts`、`UiInputEventType.ts`、`UiSizerDimensionOptions.ts`、`UiSizerHorizontalAlignOptions.ts`、`UiSizerOptions.ts`、`UiSizerVerticalAlignOptions.ts`、`UiSkin.ts`、`UiSkinAttrs.ts`、`UiVerticalAlign.ts`<br>`ui/utils/`: `UiAabbCache.ts`、`UiEventAgent.ts`、`UiHelpers.ts`、`UiSizerHelpers.ts`、`UiSizerInfo.ts`、`UiSkinAttrHelpers.ts`、`UiSkinInfo.ts` |
| 棋盘/预览 View 与对象池 | 17 | `actionPlanners/ActionPlannerView.ts`、`baseWar/view/WarView.ts`、`baseWar/view/BwCursorView.ts`、`baseWar/view/BwGridVisualEffectView.ts`、`common/view/CommonMapView.ts`、`fields/FieldView.ts`、`maps/views/MapBorder.ts`、`maps/views/GridBorder.ts`、`tiles/TileMapView.ts`、`tiles/TileView.ts`、`tiles/TileViewPool.ts`、`tiles/TileViewBox.ts`、`tiles/TileViewBoxPool.ts`、`units/UnitMapView.ts`、`units/UnitView.ts`、`units/UnitViewPool.ts`、`weathers/View.ts` |

> **导出顺序校验**：`internalBoard.ts` 中 `Egret_*` 必须早于 `Ui_Components_UiContainerBase` / `Ui_Components_UiContainer` / `ResManager` / `Stages_EgretHost` / `Helpers_PointerInput`；`Tiles_TileView` 早于 `Tiles_TileViewPool`；`Units_UnitView` 早于 `Units_UnitViewPool`；新增的 `Stages_BoardRuntime` 放在 `internalBoard.ts` **末尾**（在全部具体 View/Pool 与 `BoardHost`/`MapPreviewHost` 之后）。

### 3.2 新增 Core 模块 `src/uiBridges/BoardViewFactory.ts`（`UiBridges_BoardViewFactory`）

> **Barrel 位置**：放在 `src/internal.ts` L17（`UiBridges_AppUiBridge`）附近，确保早于全部战局 Model、`Helpers_GameFlow`（L389）与 `UiBridges_MapPreviewBridge`（L21），**零 TDZ**。

#### 3.2.1 10 个最小 View 接口（精确对齐实测调用签名）

1. **更新 [IActionPlannerView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/actionPlanners/IActionPlannerView.ts)**：移除 `import type { Ui_Interfaces_IUiContainer }` 以及 `getContainerForGrids()`、`getContainerForUnits()`，仅保留 Core 契约：
   ```ts
   export interface IActionPlannerView {
       init(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner): void;
       fastInit(actionPlanner: ActionPlanners_IActionPlanner.IActionPlanner): void;
       startRunningView(): void;
       stopRunningView(): void;
       updateView(): void;
   }
   ```
   *(Board 层的 `ActionPlannerView` 类仍保留 `getContainerForGrids()` 与 `getContainerForUnits()` 供 `FieldView` 使用。)*

2. **在 `src/uiBridges/BoardViewFactory.ts` 定义其余 9 个接口**（并 `export type IBoardActionPlannerView = ActionPlanners_IActionPlannerView.IActionPlannerView;` 统一导出；注意 `moveAlongExtraPath` 所需 `GridIndexAndPathInfo` 为 Core 类型，用 `import type` 引入，避免模块求值循环）：
   ```ts
   export interface IBoardWarView {
       init(war: BaseWar_Model_War.War): void;
       fastInit(war: BaseWar_Model_War.War): void;
       startRunningView(): void;
       stopRunning(): void;
       dispose(): void;
       setInitialBoardViewTransformId(transformId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Geometries_Constants.BoardViewTransformId>): void;
       getBoardViewTransformId(): Geometries_Constants.BoardViewTransformId;
       tweenGridToCentralArea(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       moveGridToCenter(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showVibration(duration?: number, maxOffset?: number): void;
       updatePersistentText(): void;
       zoomField(stageX: number, stageY: number, isZoomIn: boolean): void;
   }

   export interface IBoardFieldView {
       init(field: Fields_Field.Field): void;
       fastInit(field: Fields_Field.Field): void;
       startRunning(): void;
       stopRunning(): void;
       dispose(): void;
   }

   export interface IBoardTileMapView {
       init(tileMap: Tiles_TileMap.TileMap): void;
       fastInit(tileMap: Tiles_TileMap.TileMap): void;
       startRunning(): void;
       stopRunning(): void;
       dispose(): void;
       resetLocationLayer(): void;
       resetMarkLayer(): void;
       updateCoZone(): void;
   }

   export interface IBoardTileView {
       dispose(): void;
       loadViewData(viewData: Partial<Tiles_TileViewData.ITileViewData>, useDefaultValues?: boolean): boolean;
       loadViewDataFromTile(tile: Tiles_Tile.Tile, war: BaseWar_Model_War.War, ignorePosition?: boolean): boolean;
   }

   export interface IBoardUnitView {
       dispose(): void;
       loadViewData(viewData: Partial<Units_UnitViewData.IUnitViewData>, useDefaultValues?: boolean): boolean;
       loadViewDataFromUnit(unit: Units_Unit.Unit, war: BaseWar_Model_War.War, ignorePosition?: boolean): boolean;
       setIsVisible(visible: boolean): void;
       moveAlongPath(params: {
           unit                : Units_Unit.Unit;
           path                : AuxiliaryTypes_GridIndex.GridIndex[];
           isDiving            : boolean;
           isBlocked           : boolean;
           aiming              : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_GridIndex.GridIndex[]>;
           updateViewAfterMove : boolean;
       }): Promise<void>;
       moveAlongExtraPath(params: {
           war    : BaseWar_Model_War.War;
           path   : GridIndexAndPathInfo[];
           aiming : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_GridIndex.GridIndex[]>;
       }): Promise<void>;
   }

   export interface IBoardUnitMapView {
       init(unitMap: Units_UnitMap.UnitMap): void;
       startRunning(): void;
       stopRunning(): void;
       dispose(): void;
       addUnitView(view: IBoardUnitView, needResetZOrder: boolean): void;
       deleteUnitView(view: IBoardUnitView): void;
   }

   export interface IBoardCursorView {
       init(cursor: BaseWar_Model_BwCursor.BwCursor): void;
       fastInit(cursor: BaseWar_Model_BwCursor.BwCursor): void;
       startRunningView(): void;
       stopRunningView(): void;
       updateView(): void;
       setIsVisible(visible: boolean): void;
       getIsVisible(): boolean;
       setTargetAreaRadius(radius: number): void;
   }

   export interface IBoardGridVisualEffectView {
       init(gridVisualEffect: BaseWar_Model_BwGridVisualEffect.BwGridVisualEffect): void;
       fastInit(gridVisualEffect: BaseWar_Model_BwGridVisualEffect.BwGridVisualEffect): void;
       startRunningView(): void;
       stopRunningView(): void;
       showEffectBlock(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectDive(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectExplosion(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectFlare(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectDamage(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectSupply(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectRepair(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectSiloExplosion(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectCoPowerActivation(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectCoSuperPowerActivation(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectCharge(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectSurface(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
       showEffectAiming(gridIndex: AuxiliaryTypes_GridIndex.GridIndex, timeMs: number): void;
   }

   export interface IBoardWeatherView {
       init(manager: Weathers_Manager.Manager): void;
       startRunningView(): void;
       stopRunningView(): void;
       resetView(isForce: boolean): void;
   }
   ```

   > **额外方法核查**：若 [BoardHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/BoardHost.ts) 调用 `WarView` 上的 `setSafeAreaPadding`、`getCameraState`、`getFieldContainer`、`getEffectivePadding`、`setLegacyPersistentTextVisible`、`setBoardViewTransformId`、`rotateBoard*`、`flipBoard*`、`resetBoardViewTransform` 等 Board 专属方法，这些方法**不塞进 `IBoardWarView`**，而是在 Board 层内通过 `asConcreteWarView` 收窄回 `BaseWar_View_WarView.WarView` 调用，保持 Core 接口最小化。

#### 3.2.2 工厂注册与异步懒加载 API

```ts
export interface BoardViewFactory {
    createWarView              : () => IBoardWarView;
    createFieldView            : () => IBoardFieldView;
    createTileMapView          : () => IBoardTileMapView;
    acquireTileView            : () => IBoardTileView;
    releaseTileView            : (view: IBoardTileView) => void;
    createUnitMapView          : () => IBoardUnitMapView;
    acquireUnitView            : () => IBoardUnitView;
    releaseUnitView            : (view: IBoardUnitView) => void;
    createActionPlannerView    : () => ActionPlanners_IActionPlannerView.IActionPlannerView;
    createCursorView           : () => IBoardCursorView;
    createGridVisualEffectView : () => IBoardGridVisualEffectView;
    createWeatherView          : () => IBoardWeatherView;
}

export type BoardLoader = () => Promise<void>;

export function registerFactory(factory: BoardViewFactory): () => void;
export function hasFactory(): boolean;
export function requireFactory(): BoardViewFactory;
export function registerBoardLoader(loader: BoardLoader | null): void;
export function ensureBoardLoaded(): Promise<void>;
export function resetForTest(): void;
```

- **幂等与并发不变量**：
  - `registerFactory(factory)` 使用递增 token 保护：返回的函数仅在当前工厂仍是该次注册时才清空，避免旧卸载回调误清新工厂。
  - `requireFactory()` 在 `_factory == null` 时抛出明确诊断错误：`[BoardViewFactory] Board view factory is not registered. Call Stages_BoardRuntime.install() or await ensureBoardLoaded() before constructing views.`。
  - `ensureBoardLoaded()`：
    - 若 `hasFactory()` 为 `true`，直接 `return Promise.resolve()`；
    - 若 `_loader == null`，安全 `return Promise.resolve()`（兼容纯 Core 单测环境；若后续真要 `new War(true)` 会由 `requireFactory()` 明确报错）；
    - 若存在在途 `_loadingPromise`，复用同一 Promise；
    - 失败时在 `finally` / `catch` 中清空 `_loadingPromise`（允许重试）并保留原 rejection；以 `_resetGeneration` 防止 `resetForTest()` 后过期回调污染新状态。

### 3.3 10 个 Core Model 改造清单

| Model 文件 | 原直接依赖 | 改造要点 |
|------------|-----------|----------|
| [War.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/War.ts#L9) | `BaseWar_View_WarView`、`Units_UnitView` | `_view` / `getView()` / `_setView()` 改为 `IBoardWarView`；L102 改 `requireFactory().createWarView()`；L676 回调参数改为 `IBoardUnitView \| undefined`。 |
| [Field.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/fields/Field.ts#L6) | `Fields_FieldView` | `_view` / `getView()` 改为 `IBoardFieldView`；L33 改 `requireFactory().createFieldView()`。 |
| [TileMap.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/tiles/TileMap.ts#L12) | `Tiles_TileMapView` | `_view` / `getView()` / `_setView()` 改为 `IBoardTileMapView`；L37 改 `requireFactory().createTileMapView()`。 |
| [Tile.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/tiles/Tile.ts#L27) | `Tiles_TileView`、`Tiles_TileViewPool` | `_view` / `getView()` / `_setView()` 改为 `IBoardTileView`；L84 改 `acquireTileView()`；L108 改 `releaseTileView(view)`。 |
| [UnitMap.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/units/UnitMap.ts#L6) | `Units_UnitMapView` | `_view` / `getView()` / `_setView()` 改为 `IBoardUnitMapView`；L34 改 `requireFactory().createUnitMapView()`。 |
| [Unit.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/units/Unit.ts#L45) | `Units_UnitView`、`Units_UnitViewPool` | `_view` / `getView()` / `_setView()` 改为 `IBoardUnitView`；L97 改 `acquireUnitView()`；L156 改 `releaseUnitView(view)`。 |
| [ActionPlanner.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/actionPlanners/ActionPlanner.ts#L2) | `ActionPlanners_ActionPlannerView` | `_view` 改为 `readonly _view: ActionPlanners_IActionPlannerView.IActionPlannerView = UiBridges_BoardViewFactory.requireFactory().createActionPlannerView()`。 |
| [BwCursor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/BwCursor.ts#L3) | `BaseWar_View_BwCursorView` | `_view` / `getView()` 改为 `IBoardCursorView`；L21 改 `requireFactory().createCursorView()`。 |
| [BwGridVisualEffect.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/BwGridVisualEffect.ts#L2) | `BaseWar_View_BwGridVisualEffectView` | `_view` / `getView()` 改为 `IBoardGridVisualEffectView`；L10 改 `requireFactory().createGridVisualEffectView()`。 |
| [weathers/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/weathers/Manager.ts#L7) | `Weathers_View` | `_view` / `getView()` 改为 `IBoardWeatherView`；L25 改 `requireFactory().createWeatherView()`。 |

> **关键不变量**：`isNeedView === false` 时 10 个 Model **严禁调用 `requireFactory()`**，保证无头推演/AI/回放校验/纯 Core 单测零依赖工厂注册。

### 3.4 解除其余 3 处 Core 耦合与顺手修复

1. **[notifications/Mapping.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/notifications/Mapping.ts#L7)**（L318 `PointerGlobalMove`）：
   - 移除 `type Helpers_PointerInput` 导入；
   - 在 `Mapping.ts` 定义 Core 结构超类型：
     ```ts
     export type PointerGlobalMovePayload = {
         pointerId    : number;
         stageX       : number;
         stageY       : number;
         wheelValue   : number | undefined;
         lastHover    : unknown;
         currentHover : unknown;
         lastPress    : unknown;
         currentPress : unknown;
         rawEvent     : PointerEvent | WheelEvent | undefined;
         dispatcher   : unknown;
     };
     ```
   - `PointerGlobalMove: PointerGlobalMovePayload;` 与 Board 层的 `Helpers_PointerInput.PointerUnifiedEventData` 保持完全结构兼容，零运行时改变。

2. **[stages/DomHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/DomHost.ts) 与 [stages/EgretHost.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/stages/EgretHost.ts) 解耦**：
   - `EgretHost.ts`：
     - 在 `EgretHostRuntimeAdapter` 新增可选/默认字段 `setCanvasActive?: (isActive: boolean) => void`（默认调用 `UiBridges_CanvasSurfaceBridge.setCanvasActive(isActive)`）；
     - 在 `_publishSnapshotIfChanged()` 中，当 `activeRenderLeaseCount` 变化（或首次激活）时同步调用 `setCanvasActive(next.activeRenderLeaseCount > 0)`；在 `resetForTest()` 中调用 `setCanvasActive(false)`（若存在）；
     - **注意**：`src/internalBoard.ts` 中 `UiBridges_CanvasSurfaceBridge` 已由 `export * from "./internal.ts";` 提前导出，零 TDZ。
   - `DomHost.ts`：
     - **移除** `Stages_EgretHost` 导入及 `DomHostRuntimeAdapter` 中的 `getEgretHostSnapshot` / `subscribeEgretHost`；
     - 改为在 `DomHostRuntimeAdapter` 使用 `getCanvasSurfaceSnapshot: () => UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot` 与 `subscribeCanvasSurface: (listener: ...) => () => void`（默认绑定 `UiBridges_CanvasSurfaceBridge.getSnapshot` / `subscribe`）；
     - `install()` 订阅 `CanvasSurfaceBridge`，根据 `snapshot.isCanvasActive` 同步调用 `applyCanvasVisibility(snapshot.isCanvasActive)`；
     - **保留** `getMapPreviewSnapshot` / `subscribeMapPreview` 同步 `UiBridges_CanvasSurfaceBridge.setMapPreviewActive(snapshot.isOpen)`（最小化 `dom-host.test.mjs` 改动面）；
     - **新增导出** `getTextInputContainer(): HTMLDivElement | null`（默认 `document.getElementById(DOM_IDS.textInputContainer) as HTMLDivElement | null`，并在 `DomHostRuntimeAdapter` 补充可选字段），供 `UiTextInput.ts` 消除 `window.TEXT_INPUT_CONTAINER` 直读。
     - **边界护栏**：将 `'src/stages/DomHost.ts'` 加入 `tests/infra-egret-boundary.test.mjs` 的 `BOUNDARY_EXACT`（该测试只扫描 AST 标识符引用，不因文件名包含 `stages/` 误报）。

3. **[units/UnitViewData.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/units/UnitViewData.ts#L15)**：
   - 补齐第 15、17、18 行相对导入缺失的 `.ts` 扩展名（`"../internal.ts"`、`"../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts"`、`"../proto/schema/CommonProto/WarSerialization/SerialUnit.ts"`）。

### 3.5 Board 侧 `Stages_BoardRuntime`、安全收窄助手与懒加载接线

1. **新建 `src/stages/BoardRuntime.ts`（导出名 `Stages_BoardRuntime`，放于 `src/internalBoard.ts` 末尾）**：
   - 提供 `install(): void`（幂等）、`uninstallForTest(): void`、`isInstalled(): boolean`；
   - `install()` 依次执行：
     1. 调用 `UiBridges_BoardViewFactory.registerFactory(_defaultBoardViewFactory)` 并保存 unregister 句柄；
        - `releaseTileView(view)` 内部先 `view.dispose()` 再 `Tiles_TileViewPool.TileViewPool.getInstance().release(asConcreteTileView(view))`（**严格保留原 `Tile.ts:107-108` 的先 dispose 后 release 顺序**）；
        - `releaseUnitView(view)` 同样严格保留先 `dispose()` 后 `Units_UnitViewPool.UnitViewPool.getInstance().release(asConcreteUnitView(view))`；
     2. 调用 `Stages_BoardHost.install()`；
     3. 调用 `Stages_MapPreviewHost.install()`。
   - 同时导出带运行时 `instanceof` 校验的轻量收窄助手（供 `BoardHost.ts`、`FieldView.ts`、`WarView.ts`、`TileMapView.ts`、`UnitMapView.ts` 把 Core 的 `IBoard*View` 安全转回具体 Egret 容器类）：
     - `asConcreteWarView`、`asConcreteFieldView`、`asConcreteTileMapView`、`asConcreteTileView`、`asConcreteUnitMapView`、`asConcreteUnitView`、`asConcreteActionPlannerView`、`asConcreteCursorView`、`asConcreteGridVisualEffectView`、`asConcreteWeatherView`。
   - `uninstallForTest()` 按逆序卸载 `MapPreviewHost` → `BoardHost` → `unregisterFactory`。

2. **更新 [LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts)**：
   - `install()`（L62–63）合并为调用 `Stages_BoardRuntime.install()`；
   - `uninstallForTest()`（L84–88）合并为调用 `Stages_BoardRuntime.uninstallForTest()`。

3. **接入 `ensureBoardLoaded()` 异步懒加载入口**：
   - **[GameFlow.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/GameFlow.ts)**：在全部 5 个战局入口函数顶部 `loadWar(...)` 之前插入 `await UiBridges_BoardViewFactory.ensureBoardLoaded();`：
     - `gotoMultiPlayerWar`（L59）
     - `gotoReplayWar`（L82）
     - `gotoHalfwayReplayWar`（L105）
     - `gotoSinglePlayerWar`（L128）
     - `gotoMapEditorWar`（L174）
   - **[MapPreviewBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/MapPreviewBridge.ts#L228)**：`open(options)` 改为 `async`：若 `_adapter == null`，先 `await UiBridges_BoardViewFactory.ensureBoardLoaded();`，再检查若仍为 `null` 则 `return`。

4. **70 个 Board 文件导入路径迁移**：
   - 将表 3.1 中全部 70 个 Board 模块对 `internal.ts` 的相对导入统一替换为同深度的 `internalBoard.ts`（如 `../internal.ts` → `../internalBoard.ts`、`../../internal.ts` → `../../internalBoard.ts`、`./internal.ts` → `./internalBoard.ts`）。
   - **[internalLegacy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internalLegacy.ts#L3)**：首行由 `export * from "./internal.ts";` 改为 `export * from "./internalBoard.ts";`（**全部 362+ 个 Legacy 面板文件零改动**）。

---

## 4. 改造项 2：Core 层 `PanelOpenDataMap` 与 `PanelOverrideRegistry` 强类型化

### 4.1 新建 Core 模块 `src/uiBridges/PanelOpenDataMap.ts`（`UiBridges_PanelOpenDataMap`）

> **Barrel 位置**：放在 `src/internal.ts` 中 `UiBridges_AppUiBridge`、`UiBridges_WarUiBridge` 之后、`UiBridges_PanelOverrideRegistry` 之前，零 TDZ。

首批精确覆盖 **59** 个高频面板（已逐一与现有旧面板 `OpenData` 核对；`CommonErrorPanel` / `BwBeginTurnPanel` 等带桥接差异字段按真实面板 `OpenData` 定义）：

| 分组 | 数量 | `panelId` 与精确 `OpenData` 类型来源 |
|------|------|--------------------------------------|
| `AppUiBridge` 通用弹窗与工具 | 28 | • `CommonAlertPanel`: `UiBridges_AppUiBridge.AlertOptions`<br>• `CommonConfirmPanel`: `UiBridges_AppUiBridge.ConfirmOptions`<br>• `CommonErrorPanel`: `{ content: string; callback?: () => any; }` *(较 `AppUiBridge.showError` 多可选 `callback`)*<br>• `CommonBlockPanel`: `UiBridges_AppUiBridge.BlockOptions`<br>• `CommonHelpPanel`: `UiBridges_AppUiBridge.HelpOptions`<br>• `CommonInputPanel`: `UiBridges_AppUiBridge.InputTextOptions`<br>• `CommonInputIntegerPanel`: `UiBridges_AppUiBridge.InputIntegerOptions`<br>• `CommonInputNullableIntegerPanel`: `UiBridges_AppUiBridge.InputNullableIntegerOptions`<br>• `CommonInputShortLangTextPanel`: `UiBridges_AppUiBridge.InputShortLangTextOptions`<br>• `CommonInputLanguageTextPanel`: `UiBridges_AppUiBridge.InputLanguageTextOptions`<br>• `CommonInputDurationPanel`: `UiBridges_AppUiBridge.InputDurationOptions`<br>• `CommonChooseSingleNumberPanel`: `UiBridges_AppUiBridge.ChooseSingleNumberOptions`<br>• `CommonChooseMultiNumberPanel`: `UiBridges_AppUiBridge.ChooseMultiNumberOptions`<br>• `CommonChooseMultiIntegerPanel`: `UiBridges_AppUiBridge.ChooseMultiIntegerOptions`<br>• `CommonChooseCoAndColorPanel`: `UiBridges_AppUiBridge.ChooseCoAndColorOptions`<br>• `CommonChooseSingleMapEditorSlotPanel`: `UiBridges_AppUiBridge.ChooseSingleMapEditorSlotOptions`<br>• `CommonChooseSingleSkinIdPanel`: `UiBridges_AppUiBridge.ChooseSingleSkinIdOptions`<br>• `CommonChooseSingleCoIdPanel`: `UiBridges_AppUiBridge.ChooseSingleCoIdOptions`<br>• `CommonChooseMultiUnitTypePanel`: `UiBridges_AppUiBridge.ChooseMultiUnitTypeOptions`<br>• `CommonChooseSingleNormalMapIdPanel`: `UiBridges_AppUiBridge.ChooseSingleNormalMapIdOptions`<br>• `CommonChooseSingleSpmSaveSlotPanel`: `UiBridges_AppUiBridge.ChooseSingleSpmSaveSlotOptions`<br>• `CommonShowMapPanel`: `UiBridges_AppUiBridge.ShowMapOptions`<br>• `CommonCoInfoPanel`: `UiBridges_AppUiBridge.ShowCoInfoOptions`<br>• `UserPanel`: `{ userId: number }`<br>• `ChatPanel`: `{ toTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget }`<br>• `RlwPostBattleConfirmPanel`: `void`<br>• `RlwTalentRewardPanel`: `void`<br>• `RlwRunSummaryPanel`: `UiBridges_AppUiBridge.RlwRunSummaryOptions \| void` |
| `WarUiBridge` 战局演出 | 4 | • `BwBeginTurnPanel`: `UiBridges_WarUiBridge.BeginTurnOptions & { callbackOnFinish: () => void }`<br>• `BwCaptureProgressPanel`: `UiBridges_WarUiBridge.CaptureProgressOptions & { callbackOnFinish: () => void }`<br>• `BwBigDialoguePanel`: `UiBridges_WarUiBridge.BigDialogueOptions & { callbackOnClose: () => void }`<br>• `BwSmallDialoguePanel`: `UiBridges_WarUiBridge.SmallDialogueOptions & { callbackOnClose: () => void }` |
| 认证 | 6 | • `UserLoginBackgroundPanel`: `void`<br>• `UserLoginPanel`: `void`<br>• `UserRegisterPanel`: `void`<br>• `UserCompleteAccountPanel`: `void`<br>• `UserSetPasswordPanel`: `void`<br>• `UserSetPasswordWithEmailPanel`: `{ account: string }` |
| 大厅与广播 | 7 | • `BroadcastPanel`: `void`<br>• `LobbyBackgroundPanel`: `void`<br>• `LobbyTopPanel`: `void`<br>• `LobbyTopRightPanel`: `void`<br>• `LobbyBottomPanel`: `void`<br>• `LobbyPanel`: `void`<br>• `LobbyStartPanel`: `void` |
| 战局常驻 / 核心 HUD | 14 | • `BwBackgroundPanel`: `void`<br>• `MpwTopPanel`: `{ war: MultiPlayerWar_Model_MpwWar.MpwWar }`<br>• `MpwSidePanel`: `{ war: MultiPlayerWar_Model_MpwWar.MpwWar }`<br>• `SpwTopPanel`: `{ war: SinglePlayerWars_War.War }`<br>• `SpwSidePanel`: `{ war: SinglePlayerWars_War.War }`<br>• `RwTopPanel`: `{ war: ReplayWar_Model_RwWar.RwWar }`<br>• `HrwTopPanel`: `{ war: HalfwayReplayWar_Model_HrwWar.HrwWar }`<br>• `MeTopPanel`: `void`<br>• `ActionPlannerPanel`: `{ war: BaseWar_Model_War.War }`<br>• `BwTileBriefPanel`: `{ war: BaseWar_Model_War.War }`<br>• `BwUnitBriefPanel`: `{ war: BaseWar_Model_War.War }`<br>• `BwDamagePreviewPanel`: `{ war: BaseWar_Model_War.War }`<br>• `BwUnitActionsPanel`: `{ war: BaseWar_Model_War.War; destination: AuxiliaryTypes_GridIndex.GridIndex; actionList: BaseWar_Model_BwTypes.DataForUnitAction[] }`<br>• `BwProduceUnitPanel`: `{ gridIndex: AuxiliaryTypes_GridIndex.GridIndex; war: BaseWar_Model_War.War }` |

导出类型：
```ts
export type KnownPanelId = keyof KnownPanelOpenDataMap;
export type PanelOpenData<K extends KnownPanelId> = KnownPanelOpenDataMap[K];
```

### 4.2 升级 [PanelOverrideRegistry.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOverrideRegistry.ts)

为 `registerOverride` 提供双重载（运行逻辑 100% 不变）：
```ts
export function registerOverride<K extends UiBridges_PanelOpenDataMap.KnownPanelId>(
    panelId : K,
    handler : PanelOverrideHandler<UiBridges_PanelOpenDataMap.KnownPanelOpenDataMap[K]>,
): () => void;
export function registerOverride<T = unknown>(
    panelId : Exclude<string, UiBridges_PanelOpenDataMap.KnownPanelId>,
    handler : PanelOverrideHandler<T>,
): () => void;
export function registerOverride(
    panelId : string,
    handler : PanelOverrideHandler<any>,
): () => void {
    // ... 原实现不变
}
```
同时 `unregisterOverride`、`getOverride`、`hasOverride` 参数类型放宽为 `UiBridges_PanelOpenDataMap.KnownPanelId | (string & {})`，既保留已知 ID 自动补全，又 100% 兼容既有字符串调用与单测。

### 4.3 [GamePanels_Dict.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Dict.ts) 编译期防漂移断言

在 `Dict.ts` 末尾添加纯类型校验（零运行时开销，施工时通过 `npm run check` 验证 59 项全部绿灯）：
```ts
type _PanelConfigData<C> = C extends GamePanels_Types.PanelConfig<infer T> ? T : never;
type _AreMutuallyAssignable<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type _CheckKnownPanelIdsInDict<T extends PanelId> = T;
type _EnsureAllKnownIdsExist = _CheckKnownPanelIdsInDict<UiBridges_PanelOpenDataMap.KnownPanelId>;
type _MismatchedKnownPanels = {
    [K in UiBridges_PanelOpenDataMap.KnownPanelId]:
        _AreMutuallyAssignable<_PanelConfigData<DictType[K]>, UiBridges_PanelOpenDataMap.KnownPanelOpenDataMap[K]> extends true
            ? never
            : K;
}[UiBridges_PanelOpenDataMap.KnownPanelId];
type _AssertNoKnownPanelMismatch<T extends never> = T;
type _KnownPanelOpenDataDriftGuard = _AssertNoKnownPanelMismatch<_MismatchedKnownPanels>;
```
> **注意**：`CommonAlertPanel`、`CommonConfirmPanel` 等若出现 `() => any` 与 `() => unknown`、`void` 与 `undefined` 的细微差异，施工时应以旧面板实际 `OpenData` 为准调整 `PanelOpenDataMap`（或将 `CommonErrorPanel.OpenData` 与 `AppUiBridge.ErrorOptions` 统一），**不得放宽 `_AreMutuallyAssignable` 断言**。

---

## 5. 改造项 3：`Helpers_AppEnv` 收口 `window.*` 全局变量

### 5.1 新建 Core 模块 `src/helpers/AppEnv.ts`（`Helpers_AppEnv`）

> **Barrel 位置**：放在 `src/internal.ts` L16（`Logger`）**之前**，确保早于 `Logger`、`GameVersions_Utils`、`LocalData_Utils`、`Networks_Manager`、`Users_Model`、`AppSessions_AppCore`、`AppSessions_LocalSettingsController`，零 TDZ。  
> **兼容性承诺**：**零改动** [index.html](file:///d:/Project/TinyWars/TinyWarsClientInVite/index.html) 与 [utils/publisher/index.js](file:///d:/Project/TinyWars/TinyWarsClientInVite/utils/publisher/index.js)。

```ts
import type { GameVersions_Constants } from "../internal.ts";

export interface ApkInjectBridge {
    readonly getScreenOrientation : () => number;
    readonly setScreenOrientation : (orientation: number) => void;
}

export interface AppEnvOverrides {
    readonly clientVersion? : string;
    readonly gameVersion?   : GameVersions_Constants.TypeName;
    readonly apkBridge?     : ApkInjectBridge | null;
}

export function getClientVersion(): string;
export function isDevelopClient(): boolean; // getClientVersion() === "DEVELOP"
export function getGameVersion(): GameVersions_Constants.TypeName;
export function getApkBridge(): ApkInjectBridge | null;
export function setEnvForTest(overrides: AppEnvOverrides | null): void;
export function resetForTest(): void;
```
- 无 `overrides` 时安全读取 `typeof window !== "undefined"` 下的 `window.CLIENT_VERSION`、`window.GAME_VERSION`、`window.TW_APK_INJECT ?? null`；
- `setEnvForTest(overrides)` 仅影响测试注入，生产零副作用。

### 5.2 全部 18 个业务文件替换清单（7 Core + 11 Legacy，共 33 处访问点）

| 层级 | 文件与行号 | 替换方式 |
|------|------------|----------|
| Core (7) | `src/Logger.ts:17` | `window.CLIENT_VERSION` → `Helpers_AppEnv.getClientVersion()` |
| Core | `src/gameVersions/Utils.ts:12` | `window.GAME_VERSION` → `Helpers_AppEnv.getGameVersion()` |
| Core | `src/localData/Utils.ts:3, 6` | `window.GAME_VERSION` → `Helpers_AppEnv.getGameVersion()` |
| Core | `src/networks/Manager.ts:25, 26` | `window.CLIENT_VERSION` / `window.GAME_VERSION` → `Helpers_AppEnv.isDevelopClient()` / 注释同步 |
| Core | `src/users/Model.ts:133, 936` | `window.GAME_VERSION` → `Helpers_AppEnv.getGameVersion()` |
| Core | `src/appSessions/AppCore.ts:182` | `window.TW_APK_INJECT` → `Helpers_AppEnv.getApkBridge()` |
| Core | `src/appSessions/LocalSettingsController.ts:77` | `window.TW_APK_INJECT` → `Helpers_AppEnv.getApkBridge()` |
| Legacy (11) | `src/ui/components/UiTextInput.ts:105, 120, 260, 273, 852` | `window.TEXT_INPUT_CONTAINER` → `Stages_DomHost.getTextInputContainer()` |
| Legacy | `src/ui/components/UiTextInput.ts:768, 1226, 1300` | `window.TW_APK_INJECT` → `Helpers_AppEnv.getApkBridge()` |
| Legacy | `src/ui/components/UiPanel.ts:256, 270` | `window.CLIENT_VERSION` → `Helpers_AppEnv.getClientVersion()` |
| Legacy | `src/ui/components/UiScrollerBase.ts:223` | `window.CLIENT_VERSION` → `Helpers_AppEnv.getClientVersion()` |
| Legacy | `src/baseWar/view/BwUnitDetailPanel.ts:586` | `window.GAME_VERSION` → `Helpers_AppEnv.getGameVersion()` |
| Legacy | `src/common/view/CommonChangeVersionPanel.ts:75, 126, 188` | `window.GAME_VERSION` → `Helpers_AppEnv.getGameVersion()` |
| Legacy | `src/common/view/CommonDamageChartPanel.ts:328` | `window.GAME_VERSION` → `Helpers_AppEnv.getGameVersion()` |
| Legacy | `src/lobby/view/LobbyBottomPanel.ts:123` | `window.GAME_VERSION` → `Helpers_AppEnv.getGameVersion()` |
| Legacy | `src/lobby/view/LobbyPanel.ts:275` | `window.GAME_VERSION` → `Helpers_AppEnv.getGameVersion()` |
| Legacy | `src/users/views/UserGraphicSettingsPanel.ts:151` | `window.TW_APK_INJECT` → `Helpers_AppEnv.getApkBridge()` |
| Legacy | `src/users/views/UserLoginBackgroundPanel.ts:114, 172` | `window.TW_APK_INJECT` / `GAME_VERSION` / `CLIENT_VERSION` → `Helpers_AppEnv.*` |
| Legacy | `src/users/views/UserSettingsPanel.ts:162` | `window.GAME_VERSION` → `Helpers_AppEnv.getGameVersion()` |

> **明确不触碰**：`src/egret/Egret.ts`、`src/egret/Web.ts`、`src/helpers/Compatibility.ts` 中的浏览器引擎兼容属性（如 `WebGLRenderingContext`、`scrollTo`、`opera`）。  
> **注**：`src/ui/components/UiPanel.ts` 与 `UiScrollerBase.ts` 属于 `internalLegacy.ts`，`UiTextInput.ts` 亦属于 `internalLegacy.ts`（已核实不在 70 个 Board 模块中，可安全调用 `Stages_DomHost` 与 `Helpers_AppEnv`）。

---

## 6. 改造项 4：`src/react/` 约定、ESLint 分区、Vite 三层分包与测试边界升级

### 6.1 三层 Barrel 与 `src/react/` 边界测试护栏

1. **[tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs)**：
   - 升级 `parseDualBarrels()` 为 `parseTriBarrels()`：
     - `src/internal.ts`（Core）：仅含非 type-only `export * as NS from "./...ts";`；
     - `src/internalBoard.ts`（Board）：首行固定 `export * from "./internal.ts";`，其余均为 `export * as NS from "./...ts";`；
     - `src/internalLegacy.ts`（Legacy）：首行固定 `export * from "./internalBoard.ts";`，其余均为 `export * as NS from "./...ts";`；
     - 三者互斥、无重复、无遗漏覆盖 `src/` 下所有非 `proto/`、非 `react/`、非 `Main.ts`、非 `.d.ts` 的 `.ts` 文件。
   - **单向依赖断言**：
     - Core 文件：只能静态导入 `internal.ts`（或 `proto/`）；禁止静态/动态引用 `internalBoard.ts`、`internalLegacy.ts` 或其任何命名空间。
     - Board 文件：只能静态导入 `internalBoard.ts`（或 `proto/`）；禁止静态/动态引用 `internalLegacy.ts` 或其任何命名空间。
     - Legacy 文件：只能静态导入 `internalLegacy.ts`（或 `proto/`）。
   - **`src/react/` 规则（匹配 `.ts` 与 `.tsx`）**：
     - 免于登记任何 Barrel；
     - 仅允许相对导入 `src/react/**` 内部模块、`src/internal.ts`、`src/proto/**` 或外部裸模块（npm 包）；
     - 禁止静态导入 `internalBoard.ts` / `internalLegacy.ts` 或任何 `Egret_*` 标识符；仅允许显式动态 `import("../internalBoard.ts")` / `import("../internalLegacy.ts")` 用于按需引导加载。
   - **三条 ESM 初始化冒烟断言**：
     - Core（`loadInternalModules`）：零 `Egret_*`、零 `Stages_EgretHost`/`Stages_BoardHost`/`Stages_MapPreviewHost`/`ResManager`/`GamePanels_Dict` 导出；
     - Board（`loadBoardInternalModules`）：包含 Core + `Egret_*` + `Stages_BoardRuntime` + `Ui_Components_UiContainer`，零 `GamePanels_Dict`/`Ui_Components_UiPanel`/`UiBridges_LegacyUiShell` 导出；
     - Legacy（`loadLegacyInternalModules`）：包含全部 + `GamePanels_Dict`（`> 300` 个面板）。

2. **[tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs)**：
   - `BOUNDARY_EXACT` 新增：`'src/helpers/AppEnv.ts'`、`'src/uiBridges/BoardViewFactory.ts'`、`'src/uiBridges/PanelOpenDataMap.ts'`、`'src/stages/DomHost.ts'`（若 `isForbiddenUiOrHostIdentifier` 扫描 `Stages_` 引用，`DomHost.ts` 内部不引用任何其他 `Stages_*` 即可通过；注意 `Ui_TextInput` / `BoardRuntime` 不进 `BOUNDARY_EXACT`）。
   - 新增 AST 全局变量禁令测试：扫描全仓 `src/`（含 `src/react/`，排除 `src/proto/` 与 `src/helpers/AppEnv.ts` 与 `src/global.d.ts`），禁止出现 `window.CLIENT_VERSION`、`window.GAME_VERSION`、`window.TW_APK_INJECT`、`window.TEXT_INPUT_CONTAINER`、`window.TRANSPARENT_TOUCH_LAYER` 属性访问。

3. **[tests/helpers/load-modules.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/helpers/load-modules.mjs)**：
   - 新增导出 `loadBoardInternalModules(globals = {})`（加载 `src/internalBoard.ts`）。

### 6.2 [eslint.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/eslint.config.ts) 预配 `src/react/` 分区

- 将顶部文件匹配保持/扩展为 `["**/*.{js,mjs,cjs,ts,mts,cts,tsx}"]`；
- 追加独立分区对象（`src/react/` 之外的老代码 100% 保持现有规则不变）：
  ```ts
  {
      files : ["src/react/**/*.{ts,tsx}"],
      rules : {
          "indent"                  : "off",
          "key-spacing"             : "off",
          "object-shorthand"        : "off",
          "object-curly-newline"    : "off",
          "object-property-newline" : "off",
      },
  },
  ```
  *(后续 `npm install react` 时再在该分区追加 `eslint-plugin-react-hooks` / JSX 规则。)*

### 6.3 [vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts) 三层分包验证

- **注意 Vite 8（Rolldown）兼容性**：施工时配置 `build.rollupOptions.output.manualChunks`（函数形式按路径归一化判断）：
  - `src/internalLegacy.ts` 与 Legacy 面板目录 → `"legacy"`；
  - `src/egret/` 及表 3.1 中全部 70 个 Board 文件 + `src/stages/BoardRuntime.ts` → `"board"`；
  - 其余 Core 文件 → `"core"`；
- **验证要求**：`npm run build` 无构建错误且无异常循环 chunk 报错；检查 `dist/assets/` 中 `core-*.js` / `board-*.js` / `legacy-*.js` 物理分离且 `core` 产物不包含 `Egret` 实现代码。若 Vite 8 Rolldown 提示 `manualChunks` 弃用或推荐 `codeSplitting.groups`，以当前仓库安装的 Vite 8.3 实际支持的 API 为准并记录在验收结论中。

### 6.4 更新 [AGENTS.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/AGENTS.md)
Phase 4 结束时将 `AGENTS.md` 中的“dual barrels”规范更新为“tri-barrels (`src/internal.ts` → `src/internalBoard.ts` → `src/internalLegacy.ts`) + `src/react/` 免 Barrel 规范”（严禁修改根 `README.md`）。

---

## 7. 受影响既有测试与坑点排查清单

### 7.1 受影响既有测试

| 分类 | 测试文件 | 调整要点 |
|------|----------|----------|
| 加载器与边界守卫 (3) | `tests/helpers/load-modules.mjs`、`tests/internal-modules.test.mjs`、`tests/infra-egret-boundary.test.mjs` | 新增 `loadBoardInternalModules`；升级三层校验 + `src/react/` 规则 + `window.*` 禁令。 |
| 需切换为 `loadBoardInternalModules` 或调整断言 (13) | `dom-host.test.mjs`（同步 `CanvasSurfaceBridge` 订阅替代 `EgretHost` + `getTextInputContainer`）、`egret-host.test.mjs`（验证直接写入 `CanvasSurfaceBridge`）、`egret-webgl-renderer-leak.test.mjs`、`map-preview-host.test.mjs`、`screen-orientation.test.mjs`、`stage-screen-adapter.test.mjs`、`ui-bridges.test.mjs`、`visual-assets-view-parity.test.mjs`、`domain-read-models-m5.test.mjs`、`map-preview-actions.test.mjs`、`talent-draw-in-battle.test.mjs`、`visual-assets-color-tokens.test.mjs`、`visual-assets-icon-layers.test.mjs` | 按各自实际引用符号切换 `loadBoardInternalModules`（纯 Core 仅引 `ResManager` mock 的保持最小调整）。 |
| 独立 VM 拦截器 (2+) | `tests/board-host.test.mjs`、`tests/pointer-input.test.mjs`（施工前全局 grep `/internal(?:\.ts)?$/` 排查） | Board 文件改用 `internalBoard.ts` 后，正则须更新为匹配 `/internal(?:Board)?(?:\.ts)?$/`。 |
| 双战局测试 (2) | `tests/single-player-dual-wars.test.mjs`、`tests/roguelike-dual-war.test.mjs` | 若有用例调用真实 `War(true)` 或 `loadWar`，需注入 mock `BoardViewFactory` 并在 `afterEach` 清理。 |
| 强类型覆写注册表 (1) | `tests/panel-override-registry.test.mjs` | 确认强类型重载与既有测试用例全部兼容。 |

### 7.2 关键坑点提前预警
1. **`TileView` / `UnitView` 池化顺序**：`releaseTileView` / `releaseUnitView` 必须保持先 `view.dispose()` 再 `Pool.release(view)`，避免未清理监听器残留进对象池。
2. **`DomHost` 初始显隐态**：解耦后 `EgretHost.boot()` 之前 `CanvasSurfaceBridge.isCanvasActive` 默认 `false`，`DomHost.install()` 首次同步会执行 `applyCanvasVisibility(false)`；`LegacyUiShell.install()` 在调用 `acquireRenderLease("legacy-ui-shell")` 后立即变为 `true`，行为与改造前等价。
3. **`GameFlow.ts` 异步调用点**：5 个 `goto*War` 本身已是 `async function`，顶部加 `await UiBridges_BoardViewFactory.ensureBoardLoaded()` 不会改变其返回签名；但在纯 Core 单测中若未注册 loader，它会直接 `resolve`。
4. **`PanelOpenDataMap` 精确类型差异**：例如 `CommonErrorPanel.OpenData` 含可选 `callback?: () => any`，`BwBeginTurnPanel` 含 `callbackOnFinish`，必须以旧面板实际 `OpenData` 为准，避免为了凑齐 `AppUiBridge` 缩写而触发编译期防漂移断言失败。
5. **`Vite 8` Rolldown 分包 API**：`vite@8.3.0` 底层使用 Rolldown，配置 `manualChunks` 时关注控制台告警并验证真实 `dist/assets/` 产物体积与运行时加载顺序（避免 `board` 与 `core` 跨 chunk TDZ）。
6. **`UnitViewData.ts` 缺失 `.ts` 后缀**：L15、17、18 必须在 Phase 2 一并补齐。

---

## 8. 分阶段实施清单与全量验收方案

### Phase 1：`Helpers_AppEnv` 收口与 `DomHost` / `EgretHost` 解耦
1. 新建 `src/helpers/AppEnv.ts` 并在 `src/internal.ts`（`Logger` 之前）导出 `Helpers_AppEnv`。
2. 按表 5.2 替换全部 18 个业务文件的 33 处 `window.*` 访问点。
3. 改造 `src/stages/DomHost.ts`（补 `getTextInputContainer()`、改为订阅 `UiBridges_CanvasSurfaceBridge`）与 `src/stages/EgretHost.ts`（直接向 `CanvasSurfaceBridge` 写入 `setCanvasActive`）。

### Phase 2：`BoardViewFactory`、三层 Barrel 拆分与懒加载接线
1. 新建 `src/uiBridges/BoardViewFactory.ts`（10 接口 + `registerFactory` + `ensureBoardLoaded`），在 `src/internal.ts` 靠前位置导出。
2. 更新 `src/actionPlanners/IActionPlannerView.ts`、`src/notifications/Mapping.ts`、`src/units/UnitViewData.ts`（补 `.ts` 后缀）。
3. 改造 10 个核心战局 Model 改用 `UiBridges_BoardViewFactory`。
4. 新建 `src/internalBoard.ts` 与 `src/stages/BoardRuntime.ts`；迁移表 3.1 中全部 70 个 Board 文件的 barrel 导入到 `internalBoard.ts`；在 `BoardHost.ts`、`FieldView.ts`、`WarView.ts`、`TileMapView.ts`、`UnitMapView.ts` 接入收窄助手。
5. 将 `src/internalLegacy.ts` 首行改为 `export * from "./internalBoard.ts";`；更新 `LegacyUiShell.ts` 改为调用 `Stages_BoardRuntime.install()` / `uninstallForTest()`。
6. 在 `GameFlow.ts` 5 个 `goto*War` 与 `MapPreviewBridge.ts` `open()` 前接入 `await UiBridges_BoardViewFactory.ensureBoardLoaded()`。

### Phase 3：Core 层 `PanelOpenDataMap` 与 `PanelOverrideRegistry` 强类型
1. 新建 `src/uiBridges/PanelOpenDataMap.ts`（59 个面板），在 `src/internal.ts` 导出。
2. 升级 `src/uiBridges/PanelOverrideRegistry.ts` 双重载与类型补全。
3. 在 `src/gamePanels/Dict.ts` 添加编译期双向防漂移断言，跑 `npm run check` 至零报错。

### Phase 4：工程配置、测试护栏升级与全量验收
1. 升级 `tests/helpers/load-modules.mjs`、`tests/internal-modules.test.mjs`、`tests/infra-egret-boundary.test.mjs`。
2. 修复第 7.1 节列出的全部受影响既有测试。
3. 新增 3 个专项测试：
   - `tests/app-env.test.mjs`（默认值读取、缺失 `window` 兜底、`setEnvForTest` / `resetForTest`）；
   - `tests/board-view-factory.test.mjs`（未注册报错、幂等注册与 token 防误卸、并发 `ensureBoardLoaded` 复用同一 Promise、失败后可重试、`isNeedView=false` 不触碰工厂）；
   - `tests/panel-open-data-map.test.mjs`（59 个 key 与 `GamePanels_Dict` 对齐、覆写注册行为回归）。
4. 配置 `eslint.config.ts` 的 `src/react/**/*.{ts,tsx}` 分区与 `vite.config.ts` 三层分包规则。
5. 更新 `AGENTS.md` 中的 Barrel 规范说明。
6. **全量验证命令**（PowerShell，目录 `d:\Project\TinyWars\TinyWarsClientInVite`）：
   ```powershell
   npm run check
   npm test
   npx eslint src/helpers/AppEnv.ts src/uiBridges/BoardViewFactory.ts src/uiBridges/PanelOpenDataMap.ts src/stages/BoardRuntime.ts src/stages/DomHost.ts
   npm run build
   ```
   - 校验 `dist/assets/` 中 `core` / `board` / `legacy` chunk 物理分离且 `core` 不包含 Egret 实现；
   - 校验 `dist/index.html` 中 `window.CLIENT_VERSION = "DEVELOP";` 与 `window.GAME_VERSION = "Legacy";` 原样保留（确保 `utils/publisher/index.js` 正则替换无损）。
7. **真实浏览器冒烟检查要点**（本地 `npm run dev` + `chrome-devtools-local` MCP）：
   - 登录页与大厅正常渲染、切换游戏版本（`CommonChangeVersionPanel`）正常；
   - 进入任意战局（单人沙盒/回放/多人）棋盘正常挂载、操作与对象池回收无报错；
   - 打开全屏交互式地图预览（`MapPreviewHost`）并旋转/缩放正常；
   - 聚焦输入框验证 `#TextInputContainer`（`DomHost.getTextInputContainer()`）正常工作且控制台零报错。

---

### Phase 4 验收记录（2026-12-27）

- **前置基线提交**：Phase 1 `809df8df`、Phase 2 `3841bc5b`、Phase 3 `bfa00176`（均已落地，`tests/helpers/load-modules.mjs` 的 `loadBoardInternalModules`、`tests/app-env.test.mjs`、`tests/board-view-factory.test.mjs`、`tests/panel-open-data-map.test.mjs` 及第 7.1 节受影响测试均已就位）。
- **Phase 4 落地文件**：
  - [tests/internal-modules.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/internal-modules.test.mjs)：升级 `src/react/**/*.{ts,tsx}` 免登记/禁用三层 Barrel、仅静态导入 `src/react/**` / `src/internal.ts` / `src/proto/**` / 裸 npm 包、零 `Egret_*` 标识符、允许按需动态 `import("../internalBoard.ts")` / `import("../internalLegacy.ts")` 校验，补充 Core/Board/Legacy 禁止静态导入 `.tsx` 与非空转正/反例单测。
  - [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs)：扩展 `window` / `globalThis` 全局变量禁令扫描磁盘上的 `src/react/**/*.{ts,tsx}`（含 `.tsx`），并补充非空转单测。
  - [eslint.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/eslint.config.ts)：扩展匹配至 `tsx`，新增 `src/react/**/*.{ts,tsx}` 独立分区关闭 `indent`、`key-spacing`、`object-shorthand`、`object-curly-newline`、`object-property-newline`（老代码规则零变动）。
  - [vite.config.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/vite.config.ts)：采用 Vite `8.3.4`（Rolldown）原生 `build.rolldownOptions.output.codeSplitting.groups`，从三层 Barrel 自动派生 `core`（priority `30`，含 `src/proto/`）、`board`（priority `20`）、`legacy`（priority `10`）分组。
  - [AGENTS.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/AGENTS.md) 与 [.agents/skills/tinywars-local-dev/SKILL.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/.agents/skills/tinywars-local-dev/SKILL.md)：更新为三层 Barrel、`loadBoardInternalModules()` 与 `src/react/` 规范说明。
- **全量自动化验证**：
  - `npm run check` (`tsc --noEmit`)：exit `0`。
  - `npm test`：**725 / 725 pass**（0 fail / 0 skipped）。
  - `npm run testEgretCircleRef`：**7 / 7 pass**。
  - ESLint：7 个目标文件（`AppEnv.ts`、`BoardViewFactory.ts`、`PanelOpenDataMap.ts`、`BoardRuntime.ts`、`DomHost.ts`、`eslint.config.ts`、`vite.config.ts`）exit `0`；分区 stdin 校验 `src/react/Demo.tsx`（2 空格缩进 + 对象简写 + JSX）exit `0`，`src/Outside.ts` exit `1`（5 errors，含 `indent`、`object-shorthand`、`key-spacing`）。
- **生产构建与分包审计**（`npm run build`，Vite `8.3.4`，耗时 `1.30s`，零弃用告警、零循环 chunk 告警）：
  - `dist/assets/rolldown-runtime-XKyaHtl9.js`（`726 B`）：static `[]`。
  - `dist/assets/core-DveHFmNm.js`（`5,771,207 B` / `gzip 817.35 kB`）：static `['./rolldown-runtime-XKyaHtl9.js']`。
  - `dist/assets/board-D-hoB9U4.js`（`457,160 B` / `gzip 122.69 kB`）：static `['./core-DveHFmNm.js']`（含 `DisplayObjectContainer`，不含 `GamePanels_Dict` / `UiPanel`）。
  - `dist/assets/legacy-jiuIyw26.js`（`2,726,553 B` / `gzip 404.10 kB`）：static `['./rolldown-runtime-XKyaHtl9.js', './core-DveHFmNm.js', './board-D-hoB9U4.js']`。
  - `dist/assets/index-BGoreNDm.js`（`3,051 B` / `gzip 1.47 kB`）：static `[]`，仅通过动态 `import('./legacy-jiuIyw26.js')` 引导。
  - `core` 产物零 Egret/Board/Legacy 实现代码：`DisplayObjectContainer` / `WebGLRenderContext` / `WebTouchHandler` / `Stages_EgretHost` / `GamePanels_Dict` / `UiZoomableMap` / `Egret_Egret` / `Egret_Web` / `TileViewPool` / `UnitViewPool` 均为 `0`（仅存 `ClientErrorCode.StageManager_AddLayer_*` 枚举字符串、`BoardViewFactory` 报错提示字符串 `"Stages_BoardRuntime.install()"` 及 `Stages_DomHost` CSS 类名字符串 `"egret-player"`）。
  - `dist/index.html` 完整保留 `window.CLIENT_VERSION = "DEVELOP";`、`window.GAME_VERSION = "Legacy";` 与 `<title>TinyWars</title>`（兼容 `utils/publisher/index.js`）。
- **真实浏览器冒烟验收**（`chrome-devtools-local` MCP）：
  - **Dev (`http://127.0.0.1:5173/` + 本地 `Twgs.MainServer` `ws://127.0.0.1:4000` / MySQL `3306`)**：
    1. **登录 / 大厅 / 版本切换**：`#outLoadingLayer` 正常移除，`Helpers_AppEnv` 返回 `DEVELOP` / `Legacy`，`Stages_BoardRuntime.isInstalled() === true`，`UiBridges_BoardViewFactory.hasFactory() === true`，`GamePanels_Dict` 含 `362` 个面板；`CommonChangeVersionPanel` 正常打开（5 项、当前选中 `Legacy`）并关闭；游客登录（`userId=1000017`）成功进入大厅，`LobbyPanel` / `LobbyTopPanel` / `LobbyTopRightPanel` / `LobbyBottomPanel` 均正常打开。
    2. **输入框挂载**：`Stages_DomHost.getTextInputContainer() === document.getElementById("TextInputContainer")`，聚焦 `UserLoginPanel` 账号输入框后 `<input>` 正确挂载至 `#TextInputContainer` 且输入事件同步更新组件文本 `"phase0c_smoke"`。
    3. **战局挂载与对象池回收**：进入 20×15（300 格）`MeWar` 确认 `WarView`/`FieldView`/`TileMapView`/`UnitMapView` 均为具体 Egret 实例、`isBoardActive === true`、`rotateBoardClockwise90` (`0 -> 1`) 与 `resetBoardViewTransform` (`1 -> 0`) 正常；退出回大厅后 `TileViewPool` (`_acquiredViews: 302 -> 2`, `_availableViews: 0 -> 300`) 与 `UnitViewPool` (`_acquiredViews: 1 -> 0`, `_availableViews: 0 -> 1`) 正确回收，`isBoardActive === false`。
    4. **全屏地图预览**：以真实 `await war.serializeForMap()` 与 `war._gameConfig` 调用 `UiBridges_MapPreviewBridge.open`，确认 `isOpen: true, isReady: true, isMapPreviewActive: true`，`rotateClockwise90()` (`0 -> 1`)、`resetTransform()` (`1 -> 0`) 与 `close()` (`isOpen: false, isMapPreviewActive: false`) 均正常。
    5. **控制台检查**：除重定向前预期的 `wss://ws_legacy.tinywars.online/` 握手失败与一次测试脚本误传普通对象引发的 `TypeError` 外，业务链路零未捕获异常。
  - **Production Preview (`http://127.0.0.1:4173/`)**：
    - `index-BGoreNDm.js`、`legacy-jiuIyw26.js`、`rolldown-runtime-XKyaHtl9.js`、`core-DveHFmNm.js`、`board-D-hoB9U4.js` 全部 HTTP `200` 加载；`#outLoadingLayer` 正常移除、Canvas 与 `#TextInputContainer`/`#tw-ui-root`/`#tw-modal-root` 就绪、`BroadcastPanel`/`UserLoginPanel`/`UserLoginBackgroundPanel` 正常打开并经截图肉眼确认 UI 完整（显示 `Classic` / `v.DEVELOP`）；零 TDZ 或运行时异常（仅预期生产 WSS 握手报错）。
- **清理与卫生**：已关闭测试标签页并停止 `vite`、`vite preview`、`Twgs.MainServer` 后台进程；未在仓库内遗留任何临时文件（本次冒烟会话复用/产生 1 条本地开发库游客会话记录 `userId=1000017`）；未执行 `git stage` / `git commit`。
