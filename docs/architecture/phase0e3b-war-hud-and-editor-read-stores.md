# Phase 0E-3b：战局与编辑器只读状态面（`WarHudStore`、`MeEditorStore`、`BwWarHudCoordinator` 拆分与 `BwHudHelpers` 下沉）设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前纯前端 **Phase 0E-3b**（承接 [phase0e3a-war-control-plane-and-side-effects.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0e3a-war-control-plane-and-side-effects.md) 战局控制面收口，聚焦**只读状态面与纯派生计算下沉**）的全部设计与验收方案，包括：补齐 9 条轻量模型通知与 2 组核心方法（`War` 伤害预览变更方法、`MeDrawer` `checkCanUndo`/`checkCanRedo`）、新建 Core 纯函数模块 `BaseWar_Model_BwHudHelpers` 并由 5 个旧 HUD 面板复调、新建单一结构化切片快照 `AppSessions_WarHudStore`（Structural Sharing）、将 Legacy [BwWarHudCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwWarHudCoordinator.ts) 拆为纯订阅薄适配层并补齐卸载清理、新建完整 `AppSessions_MeEditorStore` 并将 [MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts) 的 `_listRecent` 改由 Store 驱动，以及 2 项零白名单 AST 防回退守卫、3 套新建单测与本地真实 Chrome 三场景 E2E 验收方案。  
> **对齐状态**：已于 2026-12-28 完成单仓只读代码审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：Phase 0A ~ 0E-3a（含 [phase0e3a-war-control-plane-and-side-effects.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0e3a-war-control-plane-and-side-effects.md)）均已验收通过。

---

## 1. 背景、目标、已确认的 5 项核心决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端计划将除**战场棋盘**与**全屏交互式地图预览**外的全部 UI 重构为 **React + Tailwind**（不做 URL 路由），Egret 仅保留战场棋盘与地图预览渲染。Phase 0E-3a 已完成战局**控制面与写路径**收口（`WarInputController`、`warBackHandler`、11 条顶栏协议副作用上提、`LocalGateway` 统一返回 `Promise<void>`）；在进入 React 施工前，Phase 0E-3b 聚焦清理战局与地图编辑器**只读状态面与纯派生计算**上的 5 个实测缺口：

1. **10 个战局 HUD 面板缺乏统一只读快照**：[MpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwTopPanel.ts)、[SpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwTopPanel.ts)、[RwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/view/RwTopPanel.ts)、[HrwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/halfwayReplayWar/view/HrwTopPanel.ts)、[MpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwSidePanel.ts)、[SpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwSidePanel.ts)、[ActionPlannerPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/actionPlanners/ActionPlannerPanel.ts)、[BwTileBriefPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwTileBriefPanel.ts)、[BwUnitBriefPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwUnitBriefPanel.ts)、[BwDamagePreviewPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts) 各自订阅十余条零散的 `Notifications_Dispatcher` 事件并直接读取可变 `War` 实例 getter，不符合 React `useSyncExternalStore` 不可变快照与精细化重渲染模型。
2. **`BwWarHudCoordinator` 驻留 Legacy 层且缺少卸载清理**：[BwWarHudCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwWarHudCoordinator.ts)（72 行）直接监听 `ActionPlannerStateSet`、用 `instanceof` 判断 4 类战局并调用 `GamePanels_Manager.openPanel/closePanel` 驱动 `BwUnitActionsPanel` / `BwDamagePreviewPanel` / `BwProduceUnitPanel`；且 [LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L72) 仅在 `install()` 中调用 `init()`，在 `uninstallForTest()` 中**未清理该协调器**。
3. **地图编辑器状态私有化且模型缺失响应式通知**：[MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts#L41) 与 [L248-L327](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts#L248-L327) 把最多 30 条最近使用画笔（`_listRecent`）的去重与截断私有化在 Egret `UiScrollList` 内；[MeDrawer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeDrawer.ts) 的撤销/重做检查点、粘贴板与对称模式以及 [MeWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeWar.ts#L315) 的 `setIsMapModified` 均**不派发任何通知**，且 `MeDrawer` 缺少 `checkCanUndo()` / `checkCanRedo()` 只读 getter。
4. **4 组高复用纯业务计算散落或重复存在于旧 HUD 面板中**：
   - [BwUnitBriefPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwUnitBriefPanel.ts#L193-L206) 与 [L441-L460](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwUnitBriefPanel.ts#L441-L460)：光标可见单位列表过滤及 6 项攻击 + 6 项防御总加成公式；
   - [BwDamagePreviewPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts#L106-L245) 与 [L335-L410](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts#L335-L410)：预估攻防伤害计算（含目的地 `unitOnDestination` 临时移位/回填，当前无 `try / finally` 保护）与 ~120 行伤害计算器参数构造；
   - [SpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwSidePanel.ts#L434-L435) / [L709](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwSidePanel.ts#L709) 与 [MpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwSidePanel.ts#L389-L390) / [L691](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwSidePanel.ts#L691)：两处几乎完全复制的任务目标分组筛选逻辑；
   - [BwTileBriefPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwTileBriefPanel.ts#L225-L245)：战局内作弊加兵直接操作 `Units_Unit`、`UnitMap` 与视野刷新。
5. **5 处战局 UI 相关写操作“静默改值、不发通知”**：
   - [SinglePlayerWars_War.War](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWars/War.ts#L64) `setIsAiPaused()`；
   - [MpwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwWar.ts#L76)、[RwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwWar.ts#L108)、[HrwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/halfwayReplayWar/model/HrwWar.ts#L119) 的 `tickVisionTeamIndex()`；
   - [RwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwWar.ts#L124) `setIsShowAllUnits()`；
   - [ActionPlanner.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/actionPlanners/ActionPlanner.ts#L869-L943) 的 3 个 `setIsIgnore*ForPreviewing*Area()`；
   - [BaseWar_Model_War.War](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/War.ts#L64-L108) / [L543](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/War.ts#L543) 的 `damagePreviewSettings`（目前由 `BwDamagePreviewPanel` 原地篡改内部对象与数组）。

### 1.2 已确认的 5 项核心决策（2026-12-28）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | `WarHudStore` 形态与切片粒度 | **方案 A：单一结构化切片快照 `AppSessions_WarHudStore`** | Core 新建单模块维护不可变冻结快照 `{ warKind, header, sideActions, cursorBrief, actionPlanner, overlays, revision }`；按子切片引用复用（Structural Sharing），收到事件时仅重建受影响切片；`TimeTick`（1Hz）仅在 `MultiPlayerWar` 且 `bootRestTime` 实际变化时刷新 `header` 切片，零 Egret 依赖。 |
| 2 | `BwWarHudCoordinator` 拆分与浮层互斥 | **方案 A：`WarHudStore.overlays` 唯一意图源 + Legacy 薄适配器** | `WarHudStore.overlays` 统一托管 `unitActions` / `damagePreview` / `produceUnit` 三浮层意图（每项含同态重入 `revision`）；Legacy `BwWarHudCoordinator` 删除全部 `ActionPlannerStateSet` 监听与 `War` 子类 `instanceof` 判断，退化为纯订阅 `WarHudStore.overlays` 调 `GamePanels_Manager.openPanel/closePanel` 的薄适配器，并补齐 `uninstallForTest()` 在 `LegacyUiShell` 中对称卸载；混跑期复用 `PanelOverrideRegistry` 逐面板替换，全量 React 时停装旧适配器即可。 |
| 3 | `MeEditorStore` 范围与通知补齐 | **方案 A：完整 `AppSessions_MeEditorStore` + 4 条轻量通知 + `_listRecent` 抽离** | Core 新建 `AppSessions_MeEditorStore`；`MeDrawer` 补 `checkCanUndo()` / `checkCanRedo()` 及 `MeDrawerCheckpointChanged` / `MeDrawerPasteDataChanged` / `MeDrawerSymmetryChanged`，`MeWar.setIsMapModified` 补 `MeMapModifiedChanged`；`MeTopPanel` 删除内嵌 `MaxLengthForListRecent` 与 80 行拼接去重逻辑，改为订阅 `MeEditorStore.recentBrushes` 驱动 `_listRecent`。 |
| 4 | 纯派生计算下沉与旧 HUD 改造深度 | **方案 A：下沉 4 组纯计算至 Core 并由 5 个旧面板复调，不重写 6 个旧顶/侧栏渲染层** | 新建 `src/baseWar/model/BwHudHelpers.ts`（`BaseWar_Model_BwHudHelpers`）承载可见单位与 6+6 攻防加成、预估伤害（含 `try / finally` 回填）与计算器构造、任务目标筛选、作弊加兵；由 `BwUnitBriefPanel`、`BwDamagePreviewPanel`、`BwTileBriefPanel`、`SpwSidePanel`、`MpwSidePanel` 复调，消除双份公式；不重写 `Mpw/Spw/Rw/HrwTopPanel`、`Mpw/SpwSidePanel`、`ActionPlannerPanel` 的 Egret 布局与皮肤刷新代码。 |
| 5 | 静默写通知、异步边界与验收策略 | **方案 A：补齐 5 处轻量通知 + 纯同步 Store + AST 守卫与 Chrome 三场景 E2E** | 补齐 5 条战局轻量通知并在 `War` 增设 4 个 `damagePreviewSettings` 变更方法；`WarHudStore` 保持严格纯同步战局模型态（异步昵称/在线态/聊天未读/大厅红点留在既有 `ReadResource` / `Chat_Store` / `Lobby_BadgeStore`）；`BOUNDARY_EXACT` 补登 `BwHudHelpers.ts`，新增 2 项带合成正负例的 AST 守卫，完成全量单测 + 真实 Chrome 三场景（SPW/Replay/MapEditor）E2E 验收。 |

### 1.3 显式非目标（Non-Goals）
以下事项不属于 Phase 0E-3b，**施工时严禁顺手改动**：
- 重写 `MpwTopPanel` / `SpwTopPanel` / `RwTopPanel` / `HrwTopPanel` / `MpwSidePanel` / `SpwSidePanel` / `ActionPlannerPanel` 的 Egret 布局与皮肤刷新层。
- 在 `WarHudStore` 内聚合异步用户信息（`UserBriefInfoResource`、`UserOnlineStateResource`）、`Chat_Store` 或 `Lobby_BadgeStore`。
- 向 `AppSessions_DomainReadModelRegistry` 注册 `WarHudStore` 或 `MeEditorStore`（保持既有 `84` 项硬断言不变）。
- 改动 Phase 0D-5 / 三仓后端协议（65 个只读 Handler 限流码、4 组 `1/100s` 拆包、`NormalMapBriefData` 扩字段、独立错误上报）或 `ErrorCodeGenerator` / `langTextGenerator`。
- 安装 React / Tailwind / 任何新 npm 依赖；修改 `CommonProto.proto`、`TinyWarsGameServerCs`、`TinyWarsExternals`、任何 `.exml` 皮肤 / `AllSkins.json`、`index.html`、`package.json` 或根 `README.md`；未获明确指令时执行 `git stage` / `git commit`。

---

## 2. 现状全量代码审计总览与目标架构图

### 2.1 受影响文件精确审计表

| 层级 | 文件路径（相对 `TinyWarsClientInVite/`） | 现存状况与精确行号 | 0E-3b 处置方案 |
|------|------------------------------------------|--------------------|----------------|
| **Core（新建 3）** | `src/baseWar/model/BwHudHelpers.ts` | 不存在 | 新建纯函数模块 `BaseWar_Model_BwHudHelpers`，集中 4 组高复用计算/业务函数 |
| | `src/appSessions/WarHudStore.ts` | 不存在 | 新建单一结构化切片快照 Store（5 子切片 + Structural Sharing + 纯同步） |
| | `src/appSessions/MeEditorStore.ts` | 不存在 | 新建地图编辑器只读快照 Store（托管 `recentBrushes` 上限 30、检查点/粘贴板/对称/脏标/光标与悬停位置） |
| **Core（Barrel）** | [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L783) | L783 为末尾（`WeightedGridIndexes_Utils`） | L783 后依次追加 `BaseWar_Model_BwHudHelpers`、`AppSessions_WarHudStore`、`AppSessions_MeEditorStore` |
| **Core（修改 10）** | [src/notifications/Mapping.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/notifications/Mapping.ts#L412-L428) | L412 `SpwRetractStateLoaded`、L427 `MeWarRuleMapSimpleDialogueIdArrayChanged` | 新增 9 条轻量通知类型（5 条战局 + 4 条编辑器） |
| | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L271-L328) | L271/L274 安装、L321/L326 卸载复位 `WarSessionController` / `WarInputController` | 紧随 `WarInputController` 之后依次安装并对称卸载复位 `WarHudStore` 与 `MeEditorStore` |
| | [src/baseWar/model/War.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/War.ts#L64-L108), [L543](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/War.ts#L543) | `DamagePreviewSettings` 未导出，仅有 `getDamagePreviewSettings()` | 导出 `DamagePreviewSettings` 类型并新增 4 个带变化判定的变更方法（派发 `BwDamagePreviewSettingsChanged`） |
| | [src/singlePlayerWars/War.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWars/War.ts#L64) | `setIsAiPaused` 静默赋值 | 变化时派发 `SpwAiPausedChanged` |
| | [src/multiPlayerWar/model/MpwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwWar.ts#L76) | `tickVisionTeamIndex` 静默赋值 | 变化时派发 `BwVisionTeamIndexChanged` |
| | [src/replayWar/model/RwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwWar.ts#L108), [L124](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwWar.ts#L124) | `tickVisionTeamIndex`、`setIsShowAllUnits` 静默赋值 | 变化时分别派发 `BwVisionTeamIndexChanged`、`RwShowAllUnitsChanged` |
| | [src/halfwayReplayWar/model/HrwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/halfwayReplayWar/model/HrwWar.ts#L119) | `tickVisionTeamIndex` 静默赋值 | 变化时派发 `BwVisionTeamIndexChanged` |
| | [src/actionPlanners/ActionPlanner.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/actionPlanners/ActionPlanner.ts#L869-L943) | L869 / L881 / L943 三个 `setIsIgnore*` 静默赋值 | 变化时派发 `ActionPlannerPreviewFilterChanged` |
| | [src/mapEditors/models/MeDrawer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeDrawer.ts#L175-L181), [L243](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeDrawer.ts#L243), [L1090-L1135](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeDrawer.ts#L1090-L1135) | 无 `checkCanUndo`/`checkCanRedo`，无粘贴/对称/检查点通知 | 新增 `checkCanUndo()`、`checkCanRedo()` 及 3 条轻量通知 |
| | [src/mapEditors/models/MeWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeWar.ts#L315) | `setIsMapModified` 静默赋值 | 变化时派发 `MeMapModifiedChanged` |
| **Legacy（清理/复调 8）** | [src/baseWar/view/BwWarHudCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwWarHudCoordinator.ts) | 72 行：直连 `ActionPlannerStateSet` + `instanceof` 判断 4 类战局，无卸载 | 退化为纯订阅 `WarHudStore.overlays` 薄适配器 + 补齐 `uninstallForTest()` |
| | [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L72-L108) | L72 `init()`，`uninstallForTest()` 漏卸载协调器 | 在 `uninstallForTest()` 中对称调用 `BaseWar_View_BwWarHudCoordinator.uninstallForTest()` |
| | [src/mapEditors/views/MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts#L41), [L248-L327](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts#L248-L327) | 内嵌 `MaxLengthForListRecent = 30` 与约 80 行历史拼接 | 删除本地历史拼接，改订阅 `AppSessions_MeEditorStore.recentBrushes` 驱动 `_listRecent` |
| | [src/baseWar/view/BwUnitBriefPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwUnitBriefPanel.ts#L193-L206), [L441-L460](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwUnitBriefPanel.ts#L441-L460) | 视图层直算可见单位过滤与 6+6 项攻防加成 | 复调 `BaseWar_Model_BwHudHelpers` |
| | [src/baseWar/view/BwDamagePreviewPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts#L106-L245), [L335-L410](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts#L335-L410) | 视图层直算预估伤害、计算器参数并原地改写 `damagePreviewSettings` | 复调 `BaseWar_Model_BwHudHelpers` 与 `War` 4 个变更方法 |
| | [src/baseWar/view/BwTileBriefPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwTileBriefPanel.ts#L225-L245) | 视图层直构 `Units_Unit` 执行作弊加兵 | 复调 `BaseWar_Model_BwHudHelpers.cheatAddUnitOnMap` |
| | [src/singlePlayerWar/view/SpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwSidePanel.ts#L434-L435), [L709](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwSidePanel.ts#L709) | 本地 `getDataArrayForTaskObjectiveRenderer` | 复调 `BaseWar_Model_BwHudHelpers.getVisibleTaskObjectives` |
| | [src/multiPlayerWar/view/MpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwSidePanel.ts#L389-L390), [L691](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwSidePanel.ts#L691) | 重复的本地 `getDataArrayForTaskObjectiveRenderer` | 复调 `BaseWar_Model_BwHudHelpers.getVisibleTaskObjectives` |
| **Tests（新建 3 + 改 4）** | `tests/bw-hud-helpers.test.mjs`、`tests/war-hud-store.test.mjs`、`tests/me-editor-store.test.mjs`、`tests/bw-war-hud-coordinator.test.mjs`、`tests/infra-egret-boundary.test.mjs`、`tests/app-core-bootstrap.test.mjs`、`tests/reconnect-sync.test.mjs` | 详见第 7 节 | 新增纯函数/Store 单测与 2 项 AST 守卫，迁移旧协调器用例并补齐 mock |

### 2.2 目标架构拓扑与切片引用复用时序图

```mermaid
flowchart TD
    subgraph Models["Core 模型与输入源"]
        AWS["AppSessions_ActiveWarStore"]
        NOTIF["Notifications_Dispatcher (+9 条轻量通知)"]
        BCB["UiBridges_BoardCameraBridge (hoverSnapshot)"]
        WAR["War / MpwWar / SpwWar / RwWar / HrwWar / ActionPlanner"]
        ME["MeWar / MeDrawer"]
    end

    subgraph CoreRead["Core 只读状态面与纯函数 (internal.ts)"]
        BHH["BaseWar_Model_BwHudHelpers (可见单位/攻防加成/伤害预览/计算器/任务目标/作弊加兵)"]
        WHS["AppSessions_WarHudStore (5 不可变切片 + Structural Sharing)"]
        MES["AppSessions_MeEditorStore (画笔历史 30 / 检查点 / 粘贴 / 对称 / 脏标 / 位置)"]
    end

    subgraph Legacy["Legacy 适配与复调层"]
        COORD["BwWarHudCoordinator (纯订阅 overlays 薄适配器)"]
        MET["MeTopPanel (_listRecent 改由 Store 驱动)"]
        PANELS["BwUnitBrief / BwDamagePreview / BwTileBrief / SpwSide / MpwSide"]
    end

    subgraph FutureReact["未来 React HUD / 编辑器 UI"]
        RHUD["useSyncExternalStore(WarHudStore, selector)"]
        RME["useSyncExternalStore(MeEditorStore, selector)"]
        RASYNC["UserBrief/Online ReadResource & Chat_Store & Lobby_BadgeStore"]
    end

    WAR --> NOTIF
    ME --> NOTIF
    AWS --> WHS
    AWS --> MES
    NOTIF --> WHS
    NOTIF --> MES
    BCB --> MES
    BHH --> WHS
    BHH --> PANELS
    WHS --> COORD
    MES --> MET
    WHS -.-> RHUD
    MES -.-> RME
    RASYNC -.-> RHUD
```

```mermaid
sequenceDiagram
    participant AP as "ActionPlanner / TimerModel"
    participant N as "Notifications_Dispatcher"
    participant WHS as "AppSessions_WarHudStore"
    participant COORD as "BwWarHudCoordinator"
    participant REACT as "未来 React Header / Overlays"

    Note over AP,REACT: 场景 A：同态重入切换生产兵工厂 (prevState === nextState === ChoosingTileProductionTarget)
    AP->>N: ActionPlannerStateSet (gridA -> gridB)
    N->>WHS: _onNotifyActionPlannerStateSet
    WHS->>WHS: 复用 header / cursorBrief 原引用；重建 actionPlanner 与 overlays (produceUnit.revision++)
    WHS->>COORD: notify (仅 overlays.produceUnit 引用变化)
    COORD->>COORD: openPanel(BwProduceUnitPanel, gridB) (不重调 UnitActions / DamagePreview)
    WHS->>REACT: Header selector 命中原引用 -> 零重渲染；Overlays selector 更新

    Note over AP,REACT: 场景 B：TimeTick (1Hz)
    AP->>N: TimeTick
    N->>WHS: _onNotifyTimeTick
    alt MultiPlayerWar 且 bootRestTime 变化
        WHS->>WHS: 仅重建 header 切片 (sideActions / cursorBrief / actionPlanner / overlays 全复用)
        WHS->>COORD: overlays 引用未变 -> 零面板操作
        WHS->>REACT: 仅 Header 倒计时重渲染
    else 非 MPW 或 bootRestTime 未变
        WHS-->>N: 零快照更新、零通知
    end
```

---

## 3. 改造项 1：9 条轻量模型通知与 2 组核心方法补齐

### 3.1 [src/notifications/Mapping.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/notifications/Mapping.ts) 新增 9 条轻量通知

在 `Mapping` 类型定义中按对应区块追加以下 9 条事件（无重型载荷，纯标识/布尔/数值）：

```ts
// 战局只读状态面补充（建议紧跟 L412 SpwRetractStateLoaded 之后）
SpwAiPausedChanged: { war: SinglePlayerWars_War.War; isPaused: boolean };
BwVisionTeamIndexChanged: { war: BaseWar_Model_War.War; visionTeamIndex: number | null };
RwShowAllUnitsChanged: { war: ReplayWar_Model_RwWar.RwWar; isShowAllUnits: boolean };
ActionPlannerPreviewFilterChanged: { war: BaseWar_Model_War.War };
BwDamagePreviewSettingsChanged: { war: BaseWar_Model_War.War };

// 地图编辑器只读状态面补充（建议紧跟 L427 MeWarRuleMapSimpleDialogueIdArrayChanged 之后）
MeDrawerCheckpointChanged: { war: MapEditor_Models_MeWar.MeWar };
MeDrawerPasteDataChanged: { war: MapEditor_Models_MeWar.MeWar };
MeDrawerSymmetryChanged: { war: MapEditor_Models_MeWar.MeWar };
MeMapModifiedChanged: { war: MapEditor_Models_MeWar.MeWar; isModified: boolean };
```

> **类型导入核验**：确认 `Mapping.ts` 顶部已以 `import type` 引入 `BaseWar_Model_War`、`SinglePlayerWars_War`、`ReplayWar_Model_RwWar`、`MapEditor_Models_MeWar`（均位于 Core 层 `src/internal.ts`，零循环求值风险）。

### 3.2 战局模型 5 处变化判定通知与 `War` 伤害预览变更方法

所有 setter **必须先比较新旧值，仅在实际变化时派发通知**，避免高频冗余触发：

1. **[src/singlePlayerWars/War.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWars/War.ts#L64)**：`setIsAiPaused(isPaused: boolean)` — 当 `this._isAiPaused !== isPaused` 时赋值并派发 `SpwAiPausedChanged { war: this, isPaused }`。
2. **[src/multiPlayerWar/model/MpwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwWar.ts#L76)**、**[src/replayWar/model/RwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwWar.ts#L108)**、**[src/halfwayReplayWar/model/HrwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/halfwayReplayWar/model/HrwWar.ts#L119)**：`tickVisionTeamIndex()` — 仅当 `newVisionTeamIndex !== currentVisionTeamIndex` 时派发 `BwVisionTeamIndexChanged { war: this, visionTeamIndex: newVisionTeamIndex }`。
3. **[src/replayWar/model/RwWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwWar.ts#L124)**：`setIsShowAllUnits(isShowAllUnits: boolean)` — 当 `this._isShowAllUnits !== isShowAllUnits` 时赋值并派发 `RwShowAllUnitsChanged { war: this, isShowAllUnits }`。
4. **[src/actionPlanners/ActionPlanner.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/actionPlanners/ActionPlanner.ts#L869-L943)**：`setIsIgnoreAllyForPreviewingAttackableArea`（L869）、`setIsIgnoreEnemyForPreviewingAttackableArea`（L881）、`setIsIgnoreEnemyForPreviewingMovableArea`（L943）— 当字段实际变化时，先更新并重算预览区域与 `updateView()`，再派发 `ActionPlannerPreviewFilterChanged { war: this.getWar() }`。
5. **[src/baseWar/model/War.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/War.ts#L64-L108)** & **[L543](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/model/War.ts#L543)**：导出 `export type DamagePreviewSettings` 并保留 `getDamagePreviewSettings()` 兼容性，新增 4 个受控变更方法：
   - `setDamagePreviewEnabled(isEnabled: boolean): void` — 变化时赋值并派发 `BwDamagePreviewSettingsChanged { war: this }`；
   - `toggleDamagePreviewForcedInCoZone(playerIndex: number): void` — 找到条目则取反 `isForcedInCoZone`，否则 push `{ playerIndex, isForcedInCoZone: true, extraCommandTowerCount: 0 }`，派发 `BwDamagePreviewSettingsChanged`；
   - `adjustDamagePreviewExtraCommandTowerCount(playerIndex: number, delta: number): void` — 找到条目则更新为 `Math.max(0, current + delta)`；无条目且 `delta > 0` 时 push `{ playerIndex, isForcedInCoZone: false, extraCommandTowerCount: delta }`；仅在实际值变化时派发 `BwDamagePreviewSettingsChanged`；
   - `resetDamagePreviewSettings(): void` — 若 `isEnabled` 或 `settings.length > 0` 则清空并派发 `BwDamagePreviewSettingsChanged`。

### 3.3 `MeDrawer` 与 `MeWar` 补充方法与 4 条轻量通知

1. **[src/mapEditors/models/MeDrawer.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeDrawer.ts)**：
   - 新增 2 个只读 getter：
     - `public checkCanUndo(): boolean { return this._currentCheckpointIndex > 0; }`
     - `public checkCanRedo(): boolean { return this._currentCheckpointIndex < this._checkpointArray.length - 1; }`
   - `setDataForPasteTile`（L175）与 `setDataForPasteUnit`（L181）：赋值后派发 `MeDrawerPasteDataChanged { war: this._getWar() }`；
   - `setSymmetricalDrawType`（L243）：仅当 `this._symmetricalDrawType !== type` 时赋值并派发 `MeDrawerSymmetryChanged { war: this._getWar() }`；
   - `_addCheckpoint`（L1123）末尾：若 `this._war != null`，派发 `MeDrawerCheckpointChanged { war: this._war }`；
   - `_loadCheckpoint`（L1111）：**必须在 `war.startRunning(); war.startRunningView();` 完成之后**再派发 `MeDrawerCheckpointChanged { war }`（避免订阅方读到停止运行中的临时状态）。
2. **[src/mapEditors/models/MeWar.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeWar.ts#L315)**：
   - `setIsMapModified(isModified: boolean)`：当 `this._isMapModified !== isModified` 时赋值并派发 `MeMapModifiedChanged { war: this, isModified }`（注：保留现有参数行为，顺带留意原形参名 `hasSubmitted` 可改为语义准确的 `isModified`）。

---

## 4. 改造项 2：新建 Core 纯函数模块 `BaseWar_Model_BwHudHelpers` 及 5 个旧面板复调

### 4.1 `src/baseWar/model/BwHudHelpers.ts`（`BaseWar_Model_BwHudHelpers`）

> **边界规则**：登记至 [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) 的 `BOUNDARY_EXACT`，保证零 `Egret_*` / `Stages_*` / `Ui_*` / `GamePanels_*` 依赖。

4 组导出函数与精确契约：

1. **可见单位与 6+6 攻防加成**（源自 [BwUnitBriefPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwUnitBriefPanel.ts#L193-L206), [L421-L472](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwUnitBriefPanel.ts#L421-L472)）：
   - `getVisibleUnitsOnGrid(war: BaseWar_Model_War.War, gridIndex: AuxiliaryTypes_GridIndex.GridIndex): Units_Unit.Unit[]` — 返回目标格对当前观察者队伍可见的主单位及其装载单位列表（空则返回 `[]`）；
   - `getObserverTeamIndexSetForUnitBonus(war: BaseWar_Model_War.War): Set<number> | null` — `SinglePlayerWars_War.War` 且 `playerInTurn.getUserId() != null` 时返回含其 `teamIndex` 的 `Set`，其余返回 `null`；
   - `calculateUnitCombatBonuses(unit: Units_Unit.Unit): { readonly totalAttackBonus: number; readonly totalDefenseBonus: number }` — 严格保留原有 6 项攻击加成（`playerRule` / `globalTiles` / `promotion` / `opa` / `weather` / `co`）与 6 项防御加成（`tile` / `promotion` / `rule` / `opa` / `globalTiles` / `co`）及 `Math.floor` 舍入。

2. **预估攻防伤害与伤害计算器参数构造**（源自 [BwDamagePreviewPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts#L106-L245), [L335-L410](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts#L335-L410)）：
   - `export interface DamagePreviewResult { readonly attackDamage: number | null; readonly counterDamage: number | null; readonly attackerHp: number; readonly targetHp: number; readonly isTargetUnit: boolean; }`
   - `calculateDamagePreview(war: BaseWar_Model_War.War, cursorGridIndex: AuxiliaryTypes_GridIndex.GridIndex): DamagePreviewResult | null` — 仅在 `ChoosingUnitMovePath` 或 `ChoosingUnitAttackTarget` 且 `focusUnit` 可攻击目标格时计算；**`unitOnDestination` 的临时删除与回填必须包在 `try { ... } finally { if (unitOnDestination) unitMap.setUnitOnMap(unitOnDestination); }` 中**，根治异常时棋盘单位丢失隐患；
   - `buildDamageCalculatorData(war: BaseWar_Model_War.War, defenderGridIndex: AuxiliaryTypes_GridIndex.GridIndex): { gameConfig; weatherType; attackerData; defenderData } | null` — 完整封装原 ~120 行攻防双方 `DamageCalculatorPlayerData` 构造逻辑（含迷雾隐藏 `fund`/`citiesCount`、CO 范围懒计算、幸运上下限归一）。

3. **任务目标可见分组筛选**（源自 [SpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwSidePanel.ts#L709) 与 [MpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwSidePanel.ts#L691)）：
   - `export interface VisibleTaskObjectiveItem { readonly taskObjective: TaskObjective; readonly objectiveId: number; readonly isMain: boolean; readonly currentProgress: number; readonly maxProgress: number | null; readonly isCompleted: boolean; }`
   - `getVisibleTaskObjectives(war: BaseWar_Model_War.War, isMain: boolean): VisibleTaskObjectiveItem[]` — 过滤 `isMain === !!v.getIsMain()` 且 `!state?.getIsHidden()`，计算 `currentProgress` 与 `isCompleted`（`maxProgress != null && currentProgress >= maxProgress`）。

4. **战局作弊加兵**（源自 [BwTileBriefPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwTileBriefPanel.ts#L225-L245)）：
   - `cheatAddUnitOnMap(war: BaseWar_Model_War.War, gridIndex: AuxiliaryTypes_GridIndex.GridIndex, unitData: SerialUnit): Units_Unit.Unit` — 销毁目标格旧单位（若存在）、分配 `nextUnitId`、创建并初始化 `Units_Unit.Unit(true)`、`startRunning(war)`、`flushDataToView()`、`setUnitOnMap`、递增 `nextUnitId`、调用 `war.updateTilesAndUnitsOnVisibilityChanged(false)` 并派发 `BwUnitChanged { gridIndex }`。

### 4.2 5 个旧 HUD 面板精确复调清单
- [BwUnitBriefPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwUnitBriefPanel.ts)：`_updateView()` 改调 `getVisibleUnitsOnGrid`；`_updateLabelBonus()` 改调 `calculateUnitCombatBonuses`；移除本地 `getObserverTeamIndexSet` 与不再使用的 `Visibilities_Utils` 等导入。
- [BwDamagePreviewPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwDamagePreviewPanel.ts)：`_onTouchedGroupCalculator()` 改调 `buildDamageCalculatorData`；`_updateComponentsForDamage()` 改调 `calculateDamagePreview`；3 个设置按钮（`_onTouchedGroupSettingsSwitch`、`_onTouchedGroupCoz`、`_onTouchedBtnSubCommandTower` / `_onTouchedBtnAddCommandTower`）改调 `War` 的 3 个变更方法；清理不再使用的 `DamageCalculators_Utils` / `AuxiliaryTypes_DamageCalculatorPlayerData` 等导入。
- [BwTileBriefPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwTileBriefPanel.ts)：`callbackForAddUnit` 回调体改调 `cheatAddUnitOnMap(war, gridIndex, unitData)`；清理 `Destructions_Utils` / `Units_Unit` 导入。
- [SpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWar/view/SpwSidePanel.ts) & [MpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwSidePanel.ts)：删除两处重复的 `getDataArrayForTaskObjectiveRenderer`，改调 `BaseWar_Model_BwHudHelpers.getVisibleTaskObjectives(war, true/false)`，并同步精简 `TaskObjectiveRenderer`。

---

## 5. 改造项 3：新建 Core `AppSessions_WarHudStore` 与拆分 `BwWarHudCoordinator`

### 5.1 `src/appSessions/WarHudStore.ts`（`AppSessions_WarHudStore`）

**支持战局范围**：`MultiPlayerWar`、`SinglePlayerWar`、`ReplayWar`、`HalfwayReplayWar`（与既有 `BwWarHudCoordinator` 严格一致；`MapEditorWar` 或无活跃战局时返回冻结的空快照 `{ activeWarKind: null, header: null, sideActions: null, cursorBrief: null, actionPlanner: null, overlays: _EMPTY_OVERLAYS, revision }`）。

#### 5.1.1 不可变快照与 5 个子切片接口

```ts
export type SupportedWarHudKind =
    | "MultiPlayerWar"
    | "SinglePlayerWar"
    | "ReplayWar"
    | "HalfwayReplayWar";

export interface WarHudReplayProgress {
    readonly nextOperationId      : number;
    readonly totalOperationsCount : number;
    readonly isAutoReplay         : boolean;
    readonly pauseTimeMs          : number;
    readonly isShowAllUnits       : boolean;
    readonly isAtBeginning        : boolean;
    readonly isAtEnd              : boolean;
}

export interface WarHudHeaderSlice {
    readonly turnIndex              : number;
    readonly turnPhaseCode          : Turns_Constants.PhaseCode;
    readonly playerIndexInTurn      : number;
    readonly playerInTurnUserId     : number | null;
    readonly playerInTurnTeamIndex  : number;
    readonly playerInTurnCoId       : number;
    readonly playerInTurnSkinId     : number;
    readonly playerInTurnAliveState : Players_Constants.AliveStateId;
    readonly fund                   : number | null;
    readonly income                 : number | null;
    readonly isFundHiddenByFog      : boolean;
    readonly coEnergy               : number | null;
    readonly coMaxEnergy            : number | null;
    readonly coPowerEnergy          : number | null;
    readonly coSuperPowerEnergy     : number | null;
    readonly coZoneEnergy           : number | null;
    readonly coUsingSkillType       : CoSkills_Constants.SkillTypeId;
    readonly weatherTypeId          : number | null;
    readonly bootRestTime           : number | null;
    readonly visionTeamIndex        : number | null;
    readonly canTickVisionTeamIndex : boolean;
    readonly isAiPaused             : boolean;
    readonly singlePlayerScore      : number | null;
    readonly replayProgress         : WarHudReplayProgress | null;
}

export interface WarHudTaskObjectiveSummary {
    readonly objectiveId     : number;
    readonly isMain          : boolean;
    readonly currentProgress : number;
    readonly maxProgress     : number | null;
    readonly isCompleted     : boolean;
}

export interface WarHudSideActionsSlice {
    readonly canUseCop            : boolean;
    readonly showCop              : boolean;
    readonly canUseScop           : boolean;
    readonly showScop             : boolean;
    readonly showTalentDraw       : boolean;
    readonly hasPendingTalentDraw : boolean;
    readonly canUndo              : boolean;
    readonly canRedo              : boolean;
    readonly showRetractButtons   : boolean;
    readonly showNextUnit         : boolean;
    readonly hasIdleUnit          : boolean;
    readonly idleUnitCounts       : Readonly<{ ground: number; air: number; naval: number }>;
    readonly showNextTile         : boolean;
    readonly hasIdleTile          : boolean;
    readonly showEndTurn          : boolean;
    readonly showCancel           : boolean;
    readonly mainTaskObjectives   : readonly WarHudTaskObjectiveSummary[];
    readonly subTaskObjectives    : readonly WarHudTaskObjectiveSummary[];
}

export interface WarHudCursorTileBrief {
    readonly tileTypeId    : Tiles_Constants_Common.TileTypeId;
    readonly customName    : string | null;
    readonly defenseAmount : number;
    readonly stateKind     : "hp" | "capture" | "build" | null;
    readonly stateValue    : number | null;
    readonly locationIds   : readonly number[];
}

export interface WarHudCursorUnitBrief {
    readonly unitId            : number;
    readonly unitTypeId        : number;
    readonly playerIndex       : number;
    readonly customName        : string | null;
    readonly hp                : number;
    readonly fuel              : number;
    readonly secondaryKind     : "buildMaterial" | "produceMaterial" | "flareAmmo" | "primaryAmmo" | null;
    readonly secondaryValue    : number | null;
    readonly totalAttackBonus  : number;
    readonly totalDefenseBonus : number;
}

export interface WarHudCursorBriefSlice {
    readonly gridIndex : Readonly<{ x: number; y: number }> | null;
    readonly tile      : WarHudCursorTileBrief | null;
    readonly units     : readonly WarHudCursorUnitBrief[];
}

export interface WarHudActionPlannerSlice {
    readonly stateId                      : ActionPlanners_Constants.StateId | null;
    readonly isRequesting                 : boolean;
    readonly isExecutingAction            : boolean;
    readonly showIgnoreAlly               : boolean;
    readonly isIgnoreAlly                 : boolean;
    readonly showIgnoreEnemy              : boolean;
    readonly isIgnoreEnemy                : boolean;
    readonly damagePreview                : BaseWar_Model_BwHudHelpers.DamagePreviewResult | null;
    readonly damagePreviewSettingsEnabled : boolean;
    readonly targetForcedInCoZone         : boolean;
    readonly targetExtraCommandTowerCount : number;
}

export interface WarHudOverlayEntry<K extends "BwUnitActionsPanel" | "BwDamagePreviewPanel" | "BwProduceUnitPanel"> {
    readonly openData : UiBridges_PanelOpenDataMap.PanelOpenData<K>;
    readonly revision : number;
}

export interface WarHudOverlaysSlice {
    readonly unitActions   : WarHudOverlayEntry<"BwUnitActionsPanel"> | null;
    readonly damagePreview : WarHudOverlayEntry<"BwDamagePreviewPanel"> | null;
    readonly produceUnit   : WarHudOverlayEntry<"BwProduceUnitPanel"> | null;
}

export interface WarHudSnapshot {
    readonly activeWarKind : SupportedWarHudKind | null;
    readonly header        : WarHudHeaderSlice | null;
    readonly sideActions   : WarHudSideActionsSlice | null;
    readonly cursorBrief   : WarHudCursorBriefSlice | null;
    readonly actionPlanner : WarHudActionPlannerSlice | null;
    readonly overlays      : WarHudOverlaysSlice;
    readonly revision      : number;
}
```

> **异步隔离约束**：`WarHudHeaderSlice` 只存 `playerInTurnUserId`，**绝不**拉取或缓存昵称、在线态、聊天未读数或菜单红点；未来 React 顶/侧栏组合使用 `useReadResource(UserBriefInfoResource / UserOnlineStateResource)`、`Chat_Store` 与 `Lobby_BadgeStore`。

#### 5.1.2 事件 → 脏切片映射表（Structural Sharing）

| 触发事件 | 重建切片 | 保持原引用的切片（零不必要重渲） |
|----------|----------|----------------------------------|
| `ActiveWarStore` 切换/退出 | 全部 5 个切片（退出时清空归零） | — |
| `TimeTick`（1Hz） | 仅 `MultiPlayerWar` 且 `bootRestTime !== prev.header.bootRestTime` 时重建 `header` | `sideActions`、`cursorBrief`、`actionPlanner`、`overlays`（非 MPW 或未变化时全跳过） |
| `BwTurnIndexChanged` | `header` | 其余 4 切片 |
| `BwTurnPhaseCodeChanged` | `header`、`sideActions` | `cursorBrief`、`actionPlanner`、`overlays` |
| `BwPlayerIndexInTurnChanged` | `header`、`sideActions`、`cursorBrief`（重算观察者可见单位加成） | `actionPlanner`、`overlays` |
| `BwPlayerFundChanged` | `header` | 其余 4 切片 |
| `BwCoEnergyChanged` / `BwCoUsingSkillTypeChanged` | `header`、`sideActions` | 其余 3 切片 |
| `BwCoIdChanged` / `BwOverridingSkinIdChanged` / `BwForceWeatherTypeChanged` | `header` | 其余 4 切片 |
| `SpwAiPausedChanged` / `BwVisionTeamIndexChanged` / `RwShowAllUnitsChanged` / `ReplayAutoReplayChanged` / `RwPauseTimeChanged` / `ReplayTick` / `RwNextOperationIdChanged` | `header`（其中 `BwVisionTeamIndexChanged`、`RwShowAllUnitsChanged`、`ReplayTick` 同步刷新 `cursorBrief`） | `sideActions`、`actionPlanner`、`overlays` |
| `BwPlayerTalentDrawChanged` / `SpwRetractStateLoaded` | `header`、`sideActions`（`SpwRetractStateLoaded` 同时刷新 `cursorBrief`、`actionPlanner`） | `overlays` |
| `WarOperationNormalExecuted` | `header`、`sideActions`、`cursorBrief` | `actionPlanner`、`overlays` |
| `BwCursorGridIndexChanged` | `cursorBrief`、`actionPlanner`（更新目标伤害预览与预览设置） | `header`、`sideActions`、`overlays` |
| `ActionPlannerMovePathChanged` | `actionPlanner` | 其余 4 切片 |
| `ActionPlannerPreviewFilterChanged` / `BwDamagePreviewSettingsChanged` | `actionPlanner` | 其余 4 切片 |
| `BwTileChanged` / `BwTileBuffChanged` / `BwTileHasLocationIdSet` / `BwTileIsHighlightedChanged` / `BwTileCustomNameArrayChanged` / `BwTileCustomNameIdChanged` / `BwUnitChanged` / `BwUnitBuffChanged` / `BwUnitCustomNameArrayChanged` / `BwUnitCustomNameIdChanged` | `cursorBrief`（`BwUnitChanged` 同时刷新 `sideActions` 空闲单位计数；`BwTileChanged`/`BwUnitChanged` 在需要时刷新 `actionPlanner.damagePreview`） | `header`、`overlays` |
| `ActionPlannerStateSet`（仅当 `data.war === activeWar`） | `sideActions`、`actionPlanner`、`overlays`（**每次进入对应状态时递增该浮层 `revision`**，确保同态重入切换生产格/单位动作时产生新引用） | `header`、`cursorBrief` |

#### 5.1.3 对外 API 与生命周期
- 基于 `AuxiliaryTypes_ExternalStore.createExternalStore` 实现；
- 导出：`install(): () => void`（幂等）、`isInstalled(): boolean`、`getSnapshot(): WarHudSnapshot`、`subscribe(listener)`、`subscribeSelector(selector, listener, equals?)`、`resetForTest(): void`；
- 预留 `setRuntimeAdapterForTest`（或直接通过 `ActiveWarStore` + `Notifications_Dispatcher` 纯内存驱动，默认无需复杂 adapter）。
- 注意：非 `ActiveWar` 的事件（如后台 `innerWar` 触发的 `ActionPlannerStateSet`）若携带 `war` 字段，必须严格校验 `data.war === _activeEntry.war`。

### 5.2 [src/baseWar/view/BwWarHudCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwWarHudCoordinator.ts) 薄适配器与 `LegacyUiShell` 接线
- 删除 `ActionPlanners_Constants`、`HalfwayReplayWar_Model_HrwWar`、`MultiPlayerWar_Model_MpwWar`、`Notifications_Dispatcher`、`ReplayWar_Model_RwWar`、`SinglePlayerWars_War` 导入与 `checkShouldManageWarHud`、`ActionPlannerStateSet` 监听；
- 改为订阅 `AppSessions_WarHudStore.subscribeSelector(snap => snap.overlays, _syncOverlays)`：
  - 分别缓存 `_lastUnitActions`、`_lastDamagePreview`、`_lastProduceUnit`；
  - 仅在对应子字段引用变化时调用 `GamePanels_Manager.openPanel(panelDict.*, entry.openData)`（非空）或 `GamePanels_Manager.closePanel(panelDict.*)`（为空）；
- 导出 `init(): void`（幂等，立即同步一次当前 `overlays`）与 `uninstallForTest(): void`（退订并清空缓存引用，恢复未初始化态）；
- 在 [src/uiBridges/LegacyUiShell.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiShell.ts#L72-L108) 的 `uninstallForTest()` 中对称调用 `BaseWar_View_BwWarHudCoordinator.uninstallForTest()`。

---

## 6. 改造项 4：新建 Core `AppSessions_MeEditorStore`、`MeTopPanel._listRecent` 抽离与接线

### 6.1 `src/appSessions/MeEditorStore.ts`（`AppSessions_MeEditorStore`）

```ts
export const MAX_RECENT_BRUSH_COUNT = 30;

export type MeRecentBrushEntry =
    | { readonly kind: "tileBase";       readonly baseType: number;       readonly shapeId: number }
    | { readonly kind: "tileDecoration"; readonly decorationType: number; readonly shapeId: number }
    | { readonly kind: "tileObject";     readonly objectType: number;     readonly shapeId: number; readonly playerIndex: number }
    | { readonly kind: "unit";           readonly unitType: number;       readonly playerIndex: number };

export interface MeGridLocationInfo {
    readonly x           : number;
    readonly y           : number;
    readonly locationIds : readonly number[];
}

export interface MeEditorSnapshot {
    readonly isActive             : boolean;
    readonly isReviewingMap       : boolean;
    readonly isMapModified        : boolean;
    readonly drawerMode           : MapEditors_Constants.DrawerMode;
    readonly activeBrush          : MeRecentBrushEntry | null;
    readonly recentBrushes        : readonly MeRecentBrushEntry[];
    readonly canUndo              : boolean;
    readonly canRedo              : boolean;
    readonly hasPasteTile         : boolean;
    readonly hasPasteUnit         : boolean;
    readonly symmetricalDrawType  : Geometries_Constants.SymmetryTypeId;
    readonly isRealTimeAdjust     : boolean;
    readonly showAutoAdjustToggle : boolean;
    readonly cursorLocation       : MeGridLocationInfo | null;
    readonly hoverLocation        : MeGridLocationInfo | null;
    readonly revision             : number;
}
```

- **行为与去重规则**：
  - 仅在 `ActiveWarStore.getActiveWar()?.kind === "MapEditorWar"` 时挂接编辑器通知与 `UiBridges_BoardCameraBridge.subscribeHoverChanged`；切换/退出 `MapEditorWar` 实例时立刻退订并重置为空快照（`recentBrushes: []`）；
  - 当 `MeDrawerModeChanged` 触发且模式属于 `DrawTileBase` / `DrawTileDecoration` / `DrawTileObject` / `DrawUnit` 时，提取当前画笔描述按原精确相等规则去重（`tileBase`: `baseType+shapeId`；`tileDecoration`: `decorationType+shapeId`；`tileObject`: `objectType+shapeId+playerIndex`；`unit`: `playerIndex+unitType`），置顶插入并截断至 `MAX_RECENT_BRUSH_COUNT = 30`；
  - 订阅 `MeDrawerCheckpointChanged` 更新 `canUndo`/`canRedo`、`MeDrawerPasteDataChanged` 更新 `hasPasteTile`/`hasPasteUnit`、`MeDrawerSymmetryChanged` 更新 `symmetricalDrawType`、`MeMapModifiedChanged` 更新 `isMapModified`、`MeRealTimeAdjustChanged` 更新 `isRealTimeAdjust`、`MeAutoAdjustToggleVisibilityChanged` 更新 `showAutoAdjustToggle`、`BwCursorGridIndexChanged` / `BwTileHasLocationIdSet` 更新 `cursorLocation` / `hoverLocation`、`BoardCameraBridge.subscribeHoverChanged` 仅更新 `hoverLocation`；
  - **关键边界**：`MeDrawer._loadCheckpoint` 会临时 `war.stopRunning()` 再 `war.startRunning()`，因此 `MeEditorStore` **只以 `ActiveWarStore` 实例变化作为清历史信号**，绝不在 `stopRunning` 期间误清 `recentBrushes`。
- **对外 API**：`install(): () => void`、`isInstalled(): boolean`、`getSnapshot(): MeEditorSnapshot`、`subscribe(listener)`、`subscribeSelector(selector, listener, equals?)`、`resetForTest(): void`。

### 6.2 [src/mapEditors/views/MeTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/views/MeTopPanel.ts) `_listRecent` 改造
- 删除 L41 `const MaxLengthForListRecent = 30;`；
- 删除 `_onNotifyMeDrawerModeChanged()`（L248–L327）内全部 4 分支画笔去重拼接代码，仅保留 `this._updateGroupRight();`；
- 删除原先仅用于本地拼装的 `Helpers_Collection`（若其余行无引用）与不再需要的 `_unsubscribeHover` 重复读取（保留现有 `_updateLabelMouseHover` 或直接复用 `hoverLocation`，最小化改动面）；
- 在 `_doApplyOpenData()` 中订阅 `AppSessions_MeEditorStore.subscribeSelector(snap => snap.recentBrushes, recentBrushes => { void this._syncListRecent(recentBrushes); })` 并立即同步一次初始列表，在 `_onClosed()` 中对称退订；
- `_syncListRecent(recentBrushes)` 仅将纯 Core `MeRecentBrushEntry[]` 映射为 `DataForRecentRenderer[]` 并调用 `this._listRecent.bindData(dataArray)`。

### 6.3 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L783) 与 [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L271-L328) 接线
- **`src/internal.ts` L783 末尾追加**（零 TDZ：依赖的 `AuxiliaryTypes_ExternalStore`、`AppSessions_ActiveWarStore`、`DamageCalculators_Utils`、`Destructions_Utils`、`ForceSkins_Utils`、`LocalData_Storage`、`MultiPlayerWar_Model_MpwWar`、`SinglePlayerWars_War`、`ReplayWar_Model_RwWar`、`HalfwayReplayWar_Model_HrwWar`、`MapEditor_Models_MeWar`、`Visibilities_Utils` 均已在此之前导出）：
  ```ts
  export * as BaseWar_Model_BwHudHelpers from "./baseWar/model/BwHudHelpers.ts";
  export * as AppSessions_WarHudStore from "./appSessions/WarHudStore.ts";
  export * as AppSessions_MeEditorStore from "./appSessions/MeEditorStore.ts";
  ```
- **`src/appSessions/AppCore.ts`**：
  - 顶部导入 `AppSessions_WarHudStore`、`AppSessions_MeEditorStore`；
  - 新增 `_uninstallWarHudStore`、`_uninstallMeEditorStore` 两个句柄；
  - `bootstrap()` 中紧跟 `AppSessions_WarInputController.install()`（L274）之后依次安装：
    ```ts
    _uninstallWarHudStore?.();
    _uninstallWarHudStore = AppSessions_WarHudStore.install();

    _uninstallMeEditorStore?.();
    _uninstallMeEditorStore = AppSessions_MeEditorStore.install();
    ```
  - `resetForTest()` 中紧跟 `AppSessions_WarInputController.resetForTest()`（L326）之后对称卸载并复位。

---

## 7. 测试矩阵、AST 守卫与关键坑点预警

### 7.1 新建测试（3 个）
1. **`tests/bw-hud-helpers.test.mjs`**：
   - `getVisibleUnitsOnGrid`（迷雾不可见返回 `[]`，可见时返回主单位 + 装载单位列表）；
   - `calculateUnitCombatBonuses`（逐项核验 6 攻 + 6 防加成累加与 `Math.floor` 舍入、SPW 人类回合 `observerTeamIndexSet`）；
   - `calculateDamagePreview`（不可攻击返回 `null`、`unitOnDestination` 移位回填，以及**模拟 `getEstimatedBattleInfo` 抛错时 `finally` 仍完整恢复 `unitOnDestination`**）；
   - `buildDamageCalculatorData`（迷雾隐藏 `fund`/`citiesCount`、幸运区间 `min`/`max` 交换、主/副武器判定）；
   - `getVisibleTaskObjectives`（主/次分类、`isHidden` 过滤、`isCompleted` 边界）；
   - `cheatAddUnitOnMap`（销毁旧单位、推进 `nextUnitId`、刷新视野并派发 `BwUnitChanged`）。
2. **`tests/war-hud-store.test.mjs`**：
   - `install()` 幂等、`isInstalled()`、预存活跃战局拾取、退出/切局清空、`MapEditorWar` 忽略；
   - **切片引用复用断言（Structural Sharing）**：`TimeTick` 在非 MPW 或 `bootRestTime` 未变时零通知、MPW 变化时仅重建 `header`；移光标仅重建 `cursorBrief` + `actionPlanner`；资金变化仅重建 `header`；
   - **`ActionPlannerStateSet` 同态重入断言**：连续切换 `ChoosingTileProductionTarget`（`gridA → gridB`）及重入 `ChoosingUnitAction` 均递增 `revision` 并产生新引用；忽略他局（如 `innerWar`）事件；
   - 5 条新增战局轻量通知（`SpwAiPausedChanged`、`BwVisionTeamIndexChanged`、`RwShowAllUnitsChanged`、`ActionPlannerPreviewFilterChanged`、`BwDamagePreviewSettingsChanged`）与 `War` 4 个伤害预览变更方法联动；
   - 回放进度（`ReplayWar` / `HalfwayReplayWar`）与单人分值/撤销重做/天赋抽取按钮派生状态全覆盖。
3. **`tests/me-editor-store.test.mjs`**：
   - 仅 `MapEditorWar` 激活，退出/切换实例清空 `recentBrushes` 与编辑态；
   - 4 类画笔（`tileBase` / `tileDecoration` / `tileObject` / `unit`）置顶插入、精确去重与 `MAX_RECENT_BRUSH_COUNT = 30` 截断；
   - `MeDrawerCheckpointChanged`（`canUndo`/`canRedo`，且验证 `_loadCheckpoint` 临时 `stopRunning`/`startRunning` 不误清 `recentBrushes`）；
   - `MeDrawerPasteDataChanged`、`MeDrawerSymmetryChanged`、`MeMapModifiedChanged`、`MeRealTimeAdjustChanged`、`MeAutoAdjustToggleVisibilityChanged`、`cursorLocation` 与 `BoardCameraBridge` `hoverLocation` 联动；
   - `hoverLocation` 更新时其余状态字段与 `recentBrushes` 保持原引用。

### 7.2 受影响既有测试清单（4 个）

| 测试文件 | 调整要点 |
|----------|----------|
| [tests/bw-war-hud-coordinator.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/bw-war-hud-coordinator.test.mjs) | 将前 2 个旧用例（直派 `ActionPlannerStateSet`）改造为测试薄适配器订阅 `WarHudStore.overlays`（含幂等 `init()`、`uninstallForTest()` 退订、引用未变零调用、同态重入 `revision` 触发重开、`null` 关闭）；完整保留后半段状态机与 `AutoWarOpManager`/`Dialogue` 回归用例。 |
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) | `BOUNDARY_EXACT` 追加 `'src/baseWar/model/BwHudHelpers.ts'`；新增 2 项带合成正负例的 TypeScript AST 守卫：① `BwWarHudCoordinator.ts` 零 `ActionPlannerStateSet` 订阅且零 `HrwWar`/`MpwWar`/`RwWar`/`SpwWar` `instanceof`；② `MeTopPanel.ts` 零本地 `MaxLengthForListRecent` 常量与画笔历史 `splice` 维护。 |
| [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L256-L272) | 补齐 `AppSessions_WarHudStore` 与 `AppSessions_MeEditorStore` mock，断言 `install()` 早于 `onBeforeFirstLoginScene` 且 `resetForTest()` 对称卸载复位。 |
| [tests/reconnect-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/reconnect-sync.test.mjs#L222) | 补齐 `AppSessions_WarHudStore` 与 `AppSessions_MeEditorStore` 空实现 mock。 |

### 7.3 关键坑点提前预警（7 条）
1. **`unitOnDestination` 异常泄漏**：`calculateDamagePreview` 临时移走目的地单位后，**必须**在 `finally` 中回填，防止异常导致棋盘单位凭空消失。
2. **`ActionPlannerStateSet` 同态重入漏刷**：连点两座不同兵工厂或重入 `ChoosingUnitAction` 时状态 ID 不变，必须通过递增浮层条目的 `revision` 产出新对象引用。
3. **`TimeTick` 高频重渲风暴**：1Hz 心跳绝不能无条件创建新快照，仅 `MultiPlayerWar` 且 `bootRestTime` 实际变化时重建 `header` 切片。
4. **严禁注册进 `DomainReadModelRegistry`**：`WarHudStore` 与 `MeEditorStore` 属于战局会话级 Store，注册进去会直接破坏 `tests/domain-read-models-lifecycle.test.mjs` 的 `84` 项硬断言。
5. **`MeDrawer._loadCheckpoint` 误清历史**：检查点回滚会先 `war.stopRunning()` 再 `war.startRunning()`，通知必须在 `startRunning()` 之后派发，且 `MeEditorStore` 只以 `ActiveWarStore` 实例变化清历史。
6. **`BwWarHudCoordinator` 跨用例残留**：`LegacyUiShell.uninstallForTest()` 必须对称卸载 `BwWarHudCoordinator`，否则多个用例间会重复调用 `openPanel`。
7. **隔离 mock 同步更新**：`AppCore.ts` 新增 2 个依赖后必须同步更新 `app-core-bootstrap.test.mjs` 与 `reconnect-sync.test.mjs`，否则启动与重连单测直接报错。

---

## 8. 分阶段实施清单与全量验收方案

### Phase 1：Core 通知、纯函数与双 Store 落地
1. 更新 `src/notifications/Mapping.ts`（新增 9 条轻量通知类型）。
2. 更新 `src/baseWar/model/War.ts`、`src/singlePlayerWars/War.ts`、`src/multiPlayerWar/model/MpwWar.ts`、`src/replayWar/model/RwWar.ts`、`src/halfwayReplayWar/model/HrwWar.ts`、`src/actionPlanners/ActionPlanner.ts`、`src/mapEditors/models/MeDrawer.ts`、`src/mapEditors/models/MeWar.ts`。
3. 新建 `src/baseWar/model/BwHudHelpers.ts`、`src/appSessions/WarHudStore.ts`、`src/appSessions/MeEditorStore.ts`。
4. 更新 `src/internal.ts`（L783 后追加 3 条导出）与 `src/appSessions/AppCore.ts`（接入 `install()` / `resetForTest()`）。

### Phase 2：Legacy 薄适配与 5 个旧面板复调
1. 瘦身 `src/baseWar/view/BwWarHudCoordinator.ts`（纯订阅 `WarHudStore.overlays` + `uninstallForTest`）并在 `src/uiBridges/LegacyUiShell.ts` 对称卸载。
2. 改造 `src/mapEditors/views/MeTopPanel.ts`（删本地 `MaxLengthForListRecent` 拼接，订阅 `MeEditorStore.recentBrushes` 驱动 `_listRecent`）。
3. 5 个旧 HUD 面板复调：`BwUnitBriefPanel.ts`、`BwDamagePreviewPanel.ts`、`BwTileBriefPanel.ts`、`SpwSidePanel.ts`、`MpwSidePanel.ts`。

### Phase 3：单测、AST 守卫与静态构建校验
1. 新建 `tests/bw-hud-helpers.test.mjs`、`tests/war-hud-store.test.mjs`、`tests/me-editor-store.test.mjs`。
2. 更新 `tests/bw-war-hud-coordinator.test.mjs`、`tests/infra-egret-boundary.test.mjs`、`tests/app-core-bootstrap.test.mjs`、`tests/reconnect-sync.test.mjs`。
3. 在 `d:\Project\TinyWars\TinyWarsClientInVite` 执行全量静态校验与构建：
   ```powershell
   npm run check
   npm test
   npm run testEgretCircleRef
   npx eslint src/baseWar/model/BwHudHelpers.ts src/appSessions/WarHudStore.ts src/appSessions/MeEditorStore.ts src/baseWar/view/BwWarHudCoordinator.ts src/uiBridges/LegacyUiShell.ts src/mapEditors/views/MeTopPanel.ts src/baseWar/view/BwUnitBriefPanel.ts src/baseWar/view/BwDamagePreviewPanel.ts src/baseWar/view/BwTileBriefPanel.ts src/singlePlayerWar/view/SpwSidePanel.ts src/multiPlayerWar/view/MpwSidePanel.ts src/appSessions/AppCore.ts src/internal.ts
   npm run build
   ```
   *(若既有旧文件存在未触碰的历史风格告警，核验本次改动行零新增错误与警告。)*

### Phase 4：真实 Chrome 三场景 E2E 验收与结果记录
- 使用 `chrome-devtools-local` MCP + 本地 Vite + 本地 `Twgs.MainServer`（遵循 `tinywars-local-dev` 规范，**零生产 `window` 调试钩子**，测后清理测试标签页与临时数据）：
  1. **场景 1（单人战局 SPW）**：核验 `WarHudStore` 5 个切片数值与旧顶/侧/简报/伤害预览面板一致；测试 `BwUnitActionsPanel` / `BwDamagePreviewPanel` / `BwProduceUnitPanel` 三浮层开闭及连续切换两座不同兵工厂的同态重入；测试 AI 暂停开关、任务目标、作弊加兵与伤害预览设置切换（强行 COZ / 指挥塔增减）。
  2. **场景 2（回放战局 Replay）**：核验 `replayProgress`、`visionTeamIndex`、`isShowAllUnits` 切换同步刷新且无关切片（如 `actionPlanner` / `overlays`）保持原引用。
  3. **场景 3（地图编辑器 MapEditor）**：连续切换多类画笔核验 `MeEditorStore.recentBrushes` 与 `MeTopPanel._listRecent` 完全一致（含去重置顶与 30 条上限）；验证绘制后 `canUndo` / `isMapModified`、Undo/Redo 后 `canRedo`、复制粘贴更新 `hasPasteTile`/`hasPasteUnit`、对称模式、保存后 `isMapModified` 复位，以及悬停/光标位置同步。
  4. **控制台与清理审计**：核验零未捕获异常、零重复 Toast，清理本次测试标签页与测试槽位。
- 完成后在本节追加 **Phase 4 验收结果记录**。

### Phase 4 验收结果记录（2026-12-29）
- **Phase 4 代码核验结论**：全量静态校验、836 项单测、生产构建与真实 Chrome 三场景 E2E 全部通过，**零新增代码缺陷**，无需额外源码或测试修改。
- **5 项全量校验结果**：
  - `npm run check`（`tsc --noEmit`）：**0** 错误；
  - `npm test`（`node --experimental-vm-modules --test tests/*.test.mjs`）：**836 / 836** 通过、**0** 失败（耗时 `172.25s`）；
  - `npm run testEgretCircleRef`：**7 / 7** 通过（耗时 `11.80s`）；
  - `npx eslint src/baseWar/model/BwHudHelpers.ts src/appSessions/WarHudStore.ts src/appSessions/MeEditorStore.ts src/baseWar/view/BwWarHudCoordinator.ts src/uiBridges/LegacyUiShell.ts src/mapEditors/views/MeTopPanel.ts src/baseWar/view/BwUnitBriefPanel.ts src/baseWar/view/BwDamagePreviewPanel.ts src/baseWar/view/BwTileBriefPanel.ts src/singlePlayerWar/view/SpwSidePanel.ts src/multiPlayerWar/view/MpwSidePanel.ts src/appSessions/AppCore.ts src/internal.ts`：**0** 错误、**0** 警告（其余改动模型文件中仅 `src/baseWar/model/War.ts:15` 与 `src/replayWar/model/RwWarBase.ts:9` 存在 2 处未触碰的历史未使用 `Lang_Constants` 导入错误，按非目标范围保留未改）；
  - `npm run build`（`tsc && vite build`）：**1.69s** 构建成功（`3232` 模块，`index` / `board` / `legacy` / `core` 分包正常）。
- **真实 Chrome 三场景 E2E 验收结果**（`chrome-devtools-local` MCP + 预存本地 Vite `127.0.0.1:5173` + 预存本地 `Twgs.MainServer` `ws://127.0.0.1:4000` + MySQL `3306`；零生产 `window` 调试钩子；以本地游客静默登录态完成，不记录任何 Token）：
  1. **场景 1（单人战局 SPW，`SingleFreeWars_War` / `warType: 11`，基于回放 `1` 初始战局 20×15 地图、`canCheat: true`）**：
     - **5 切片与旧面板一致性**：与 `SpwTopPanel`、`SpwSidePanel`、`BwTileBriefPanel`、`BwUnitBriefPanel` 逐项一致——`turnIndex: 1` ↔ `"Turn 1"`、`fund: 3000` ↔ `"3000"`、`income: 5000` ↔ `"(+5000)"`、`coEnergy: 0` ↔ `"0"`、`isAiPaused: false` ↔ `"No"`、`singlePlayerScore: null` ↔ `""`；侧栏按钮可见态与空闲地面单位数（`ground: 4`）逐项一致；光标 `(7,6)` 格与 `(6,6)` 格防御值（`Math.floor(def/10) === 3` ↔ `"3"`）、状态值（`capture: 0` ↔ `"0"`）及单位简报（`id: 1, hp: 30, fuel: 70, atk: 0, def: 9`）一致；`TimeTick` 触发 **`0`** 次快照更新。
     - **三浮层开闭与双兵工厂同态重入**：`ChoosingUnitMovePath (9)` 打开 `BwDamagePreviewPanel` → `ChoosingUnitAction (4)` 打开 `BwUnitActionsPanel`（`actionCount: 2`）并关闭 `BwDamagePreviewPanel` → `Idle (0)` 全关且三浮层归 `null`；兵工厂 `(6,6)` 进入 `ChoosingTileProductionTarget (3)`（`produceUnit.revision: 2`）后直切 `(7,6)` 触发同态重入（`revision: 2 → 3`、产出新引用、`BwProduceUnitPanel` 同步切至 `(7,6)`、其余两浮层保持关闭），取消回 `Idle` 后正常关闭。
     - **伤害预览与设置切换**：P1 坦克 `(8,7)` 对敌方 `(8,8)` 基线 `63 / 2` 与 `"--- / 100"` 同面板完全一致；开启设置 + 强行 COZ + 指挥塔 `+2` 后更新为 `57 / 2`、`imgCozVisible: true`、`labelTower: "+2"`，且 `header`/`sideActions`/`cursorBrief`/`overlays` 保持原引用（Structural Sharing）。
     - **AI 暂停开关**：`setIsAiPaused(true)` 保持其余 4 切片原引用；`SpwTopPanel._onTouchedGroupPauseAi()` 切换 `false → true ("Yes") → false ("No")` 同步一致。
     - **任务目标与作弊加兵**：该战局内置任务目标为 `0/0`，与 `BwHudHelpers.getVisibleTaskObjectives` 及 `SpwSidePanel._btnTaskObjective (false)` 一致（本地库无已启用普通地图，非空主/次/隐藏/完成分支已由核心单测全覆盖）；`(0,0)` 空平原点击 `BwTileBriefPanel` 打开的 `BwTileDetailPanel` 具备非空 `callbackForAddUnit`，调用 `cheatAddUnitOnMap` 后 `nextUnitId: 9 → 10`、`cursorBrief.units` 与 `BwUnitBriefPanel` 同步出现新步兵且 `idleUnitCounts.ground: 4 → 5`。退出回大厅后 `activeWarKind` 复位 `null`。
  2. **场景 2（回放战局 Replay，回放 `1`，`70` 操作）**：
     - `TimeTick` 触发 **`0`** 次快照更新；`replayProgress`（`nextOperationId: 0`、`totalOperationsCount: 70`、`pauseTimeMs: 500`、`isAtBeginning: true`、`isShowAllUnits: true`）与 `RwTopPanel` 一致。
     - `visionTeamIndex` 循环 `null ("Auto") → 1 ("Team A") → 2 ("Team B") → null ("Auto")`、`isShowAllUnits` 切换 `true ("All") → false ("In Vision Only") → true ("All")`、`isAutoReplay` 开关首事件均**仅重建 `["header"]` 切片**，`actionPlanner`/`overlays` 保持原引用；单步/前进回合（`nextOperationId: 1 → 2`）与倒回起点（`2 → 0`、`isAtBeginning: true`）同步准确；退出后复位 `null`。
  3. **场景 3（地图编辑器 MapEditor，空槽位 `0`）**：
     - **四类画笔、去重与 30 条上限**：切换 `tileBase` / `tileDecoration` / `tileObject` / `unit` 后 `MeEditorStore.recentBrushes` 与 `MeTopPanel._listRecent` 100% 1-to-1 一致；重复选旧画笔置顶去重（长度保持 `4`）；连续推送 `34` 种不同画笔后精确截断至 **`30`** 条（`MAX_RECENT_BRUSH_COUNT`）且顺序与 `_listRecent` 完全一致（首条 `unit:16:2`、末条 `unit:2:1`）。
     - **绘制 → Undo → Redo**：绘制后 `canUndo: true` / `canRedo: false` / `isMapModified: true`；Undo 后 `canUndo: false` / `canRedo: true`；Redo 后 `canUndo: true` / `canRedo: false`；全过程 `recentBrushes` 保持原引用（未受 `_loadCheckpoint` 临时 `stopRunning`/`startRunning` 误清）。
     - **复制/粘贴、对称与位置同步**：复制地块/单位使 `hasPasteTile`/`hasPasteUnit` 依次置 `true`；6 种 `SymmetryTypeId`（`-1, 0, 1, 2, 3, 4`）逐项同步；光标 `(4,5)`（位置 `1` ↔ `"x4 y5 Location: 1"`）与悬停 `(6,7)`（位置 `2` ↔ `"Mouse Hovering: x6 y7, Location: 2"`）同步更新且 `recentBrushes` 保持原引用。
     - **保存与清理**：`saveActiveMapEditorMap()` 保存后 `isMapModified: true → false`；已调用 `reqMeDeleteSlot(0)` 删除测试槽位（`slotsAfterDel: []`），退出编辑器后 `isActive: false`、`recentBrushes.length === 0`。
  4. **控制台与清理审计**：
     - 控制台 **0** 条 `WarHudStore`/`MeEditorStore`/`BwWarHudCoordinator`/`BwHudHelpers` 报错与 **0** 重复 Toast（日志中其余报错仅含预存启动阶段重定向前 `wss://ws_legacy.tinywars.online/` 握手失败、探活 `ws://127.0.0.1:4000/` 426、1 次试探性无效 RPC 名与 31 次探针向中立地块 `Road` 传入 `playerIndex: 1` 触发的纹理名校验）。
     - 已关闭测试标签页 `21`（保留预存标签页 `4`）；端口 `3306`/`4000`/`5173`/`9222` 均为会话前预存进程，未启动新守护进程且全部保持原样；未新增临时文件，未写入任何密码或 Token，未改动根 `README.md`，未执行 `git stage` / `git commit`。
