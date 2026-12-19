# 阶段 B 实施规格：领域层与旧 UI 解耦（含键盘守卫与 GameFlow 三层拆分）

> **文档定位**：本文档为后续新会话提供可直接照单落地的技术规格与分批验收清单。所有设计决策已通过需求对齐确认，执行时严格按本文档边界推进，无需重复探索基础需求。

---

## 1. 背景与目标

### 1.1 远期背景
`TinyWarsClientInVite` 计划逐步将全部 UI 重构为 **React + Tailwind**，让 Egret 仅保留战局棋盘（`WarView`）与地图预览渲染。阶段 A（见 [phase-a-infra-egret-decoupling.md](./phase-a-infra-egret-decoupling.md)）已完成基础运行时、原生 WebSocket、帧调度器、非纹理资源加载以及纯 TS 裸 payload 事件总线的去 Egret 化。

### 1.2 本阶段（阶段 B / P1）目标
**仅修改 `TinyWarsClientInVite` 前端代码**，采用「**方案 1 增强版**」（全量非视图域清理 + 搬迁 `warEvents/*/Common.ts` 中纯编辑器弹窗分发表）完成以下解耦：
1. **引入分层混合解耦机制**：
   - **可注入 `UiBridge`**（拆分为 `AppUiBridge` 与 `WarUiBridge`）承接命令式反馈/弹窗/选择器与需要 `await` 的异步战局演出；
   - **状态驱动 HUD 协调器**（`BwWarHudCoordinator`）监听 `ActionPlannerStateSet` 驱动战局 HUD 面板（`BwUnitActionsPanel`、`BwDamagePreviewPanel`、`BwProduceUnitPanel`）；
2. **清理全部普通业务 Model / Provider**：剥离 `TimerModel`、`SoundPlayer`、`Users_Model`、`Chat_Provider`、`LobbyModel`、`CcrModel`、`McrModel`、`MfrModel`、`RogueLike_Mains_Provider`、`SpmModel`、`MpwModel`、`RwWarBase` 对 `GamePanels_Manager` / `GamePanels_Dict` / `FloatText` 的直接引用；
3. **搬迁 `warEvents` 纯编辑器弹窗分发表**：将 `openActionModifyPanel` 与 `openConditionModifyPanel` 原封不动迁入 `src/warEvent/view/`，消除 `src/warEvents/` 下 ~140 处 UI 引用；
4. **解耦战棋核心引擎**：剥离 `ActionPlanner`、`ChoosingTileProductionTarget`、`ChoosingUnitAction`、`AutoWarOpManager`、10 个 `warOperations/executors/utils/*` 执行器以及 2 个剧情对话动作（`BigDialogueSimple` / `SmallDialogueSimple`）对旧 UI 的直接依赖；
5. **升级 `KbManager` 输入守卫**：支持可编辑 DOM 元素与中文输入法合成态（`isComposing`）过滤、`window.blur` 防卡键、嵌套模态框阻塞栈 `pushBlocker()`，以及 `addListener` 返回 `unsubscribe` 清理函数；
6. **`Helpers_GameFlow` 门面兼容 + 内部三层拆分**：保留全部 `gotoXxx()` 外部签名（零波及 40+ 旧面板），内部拆出纯状态 `AppSessionController` + `LegacySceneUiCoordinator` + 薄门面 `Helpers_GameFlow`；
7. **补齐 AST 防回流守卫与聚焦单测**，防止已清理的业务域与战棋核心重新引入 `GamePanels_*`、`FloatText`、`Ui_*` 或 `Egret_*`。

### 1.3 明确不做（Non-Goals）
- **不动后端与协议**：不修改 `../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`、`../TinyWarsExternals/` 任意文件及后端 `../TinyWarsGameServerCs`（协议 `requestId` RPC 改造属于 P2）。
- **不引入 React / Tailwind / Vite 配置**：不安装 React/Tailwind 依赖，不新增 `vite.config.ts`（属于 P3）。
- **不动 Egret 画布与旧 UI 基础设施**：以下模块本阶段保持现状：
  - `src/stages/StageManager.ts`
  - `src/helpers/PointerInput.ts`
  - `src/ui/`
  - `src/egret/`
  - `src/ResManager.ts`
  - `src/actionPlanners/ActionPlannerView.ts`（`Fields_Field` 已仅在 `isNeedView === true` 时创建 `ActionPlanner` 与视图）
- **不解耦地图编辑器专用逻辑**：不改动 `src/mapEditors/models/MeDrawer.ts`，不重写 60+ 个 `Wea*Panel` / `Wec*Panel` 编辑弹窗（`openActionModifyPanel` / `openConditionModifyPanel` 仅做原样搬迁至 `src/warEvent/view/`）。
- **不批量修改 40+ 个旧面板的导航调用点**：完整保留 `Helpers_GameFlow.gotoXxx()` 等既有对外签名。

---

## 2. 全局约束与已知坑点（新会话必读）

1. **`src/internal.ts` 单入口与导出顺序约束**：
   - 遵循 `AGENTS.md` 与 `tests/internal-modules.test.mjs` 的强制约束：所有 `src/` 业务 `.ts` 文件（除 `Main.ts`、`.d.ts`、`src/proto/`）必须在 `src/internal.ts` 中以 `export * as Namespace_Name from "./path/File.ts";` 导出，模块间严禁绕过 `src/internal.ts` 直接相对导入。
   - **导出顺序敏感**：
     - 无 UI 依赖的桥接接口与会话层（`UiBridges_AppUiBridge`、`UiBridges_WarUiBridge`、`AppSessions_Types`、`AppSessions_AppSessionController`）必须排在所有消费者（`Timer_TimerModel`、`Sounds_SoundPlayer`、各业务 Model/Provider、`WarOperations_*`、`ActionPlanners_*`、`Helpers_GameFlow`）之前；
     - 绑定旧 Egret 面板的适配器与协调器（`UiBridges_LegacyUiBridgeAdapter`、`BaseWar_View_BwWarHudCoordinator`、`GamePanels_LegacySceneUiCoordinator`、`WarEvent_View_WeModifyPanelHelpers`）必须排在 `GamePanels_Dict`、`GamePanels_Manager`、`FloatText` 等旧 UI 模块之后。
2. **Node VM 测试沙箱兼容（`tests/helpers/load-modules.mjs`）**：
   - 单元测试运行在未注入完整浏览器 DOM 且未挂载 Egret UI 适配器的 VM 沙箱中。
   - `AppUiBridge` 与 `WarUiBridge` 在**未注册处理器时必须提供安全 Headless 默认实现**：
     - toast/alert/confirm/block/error/选择器等均为 no-op（`isChatPanelOpen()` 返回 `false`）；
     - 所有异步演出方法（`showBeginTurn`、`showCaptureProgress`、`showBigDialogue`、`showSmallDialogue`）**立即返回 `Promise.resolve()`**，严禁挂起导致 `outer-war-executors.test.mjs`、`roguelike-*.test.mjs`、`single-player-dual-wars.test.mjs` 等现有测试超时。
   - `KbManager` 访问 `document` / `window` / `Element` / `HTMLElement` 时需做环境判空兜底，确保纯 Node 环境下导入与调用安全。
3. **关键行为等价性提醒**：
   - `BwProduceUnitPanel` 在进入 `ChoosingTileProductionTarget` 时必须拿到准确的 `gridIndex`，离开该状态时必须关闭面板（与原 `ChoosingTileProductionTarget.ts` 行为一致）。
   - `ActionPlannerStateSet` 触发与 `ActionPlanner.updateView()` 的先后顺序必须保证 `BwUnitActionsPanel` 与 `BwDamagePreviewPanel` 不会漏开/漏关；且当 `war` 为 `MeWar` 或 `TwWar` 时**绝不能**打开这两个面板。
   - 切勿遗漏 `AutoWarOpManager` 中 SFW 返回多人战局失败时的 cancel 回滚逻辑（`war.setIsEnded(false)`、清票、`setAliveState(Alive)`）。
4. **Git 与文件规范**：
   - 严禁修改根 `README.md`。
   - 严禁私自执行 `git add` / `git commit` / `git push`。
   - 保持仓库整洁，不遗留临时脚本或临时文件；测试文件统一置于 `tests/`。

---

## 3. 架构设计约定

### 3.1 分层混合解耦模型

```text
业务 Model / Provider / WarOperations / ActionPlanner / WarEvents / AppSessionController
        │                                                       │
        │ (1) 命令式交互 & 异步演出                              │ (2) 状态变化广播
        ▼                                                       ▼
  AppUiBridge / WarUiBridge                          Notifications_Dispatcher
  (Headless 可注入接口；Node 默认 no-op/resolve)       ("ActionPlannerStateSet" / "AppSceneChanged")
        │                                                       │
        │ 启动时注入                                             │ 订阅驱动
        ▼                                                       ▼
  LegacyUiBridgeAdapter                              BwWarHudCoordinator
  (映射至 FloatText / GamePanels_Manager)            LegacySceneUiCoordinator
                                                     (未来替换为 React 声明式组件与路由)
```

### 3.2 `UiBridge` 接口设计

#### 1) `src/uiBridges/AppUiBridge.ts`（通用应用层 UI 桥，0 UI 依赖）
定义 `AppUiBridgeHandler` 与 `setHandler(handler: Partial<AppUiBridgeHandler> | null)` / `resetHandler()`（便于测试重置），暴露以下模块级调用函数：
- 轻提示：`showToast(text: string): void`、`showToastLang(textType: Lang_TextType.TextType): void`
- 基础弹窗：`showAlert(options): void`、`showConfirm(options): void`、`showError(content: string): void`
- 阻塞遮罩：`openBlock(options): void`、`closeBlock(): void`
- 通用选择器：`chooseSingleNumber(options): void`、`chooseCoAndColor(options): void`、`chooseSingleMapEditorSlot(options): void`
- 状态查询：`isChatPanelOpen(): boolean`（Headless 默认 `false`）
- Roguelike 流程弹窗：`openRlwPostBattleConfirm(): void`、`openRlwTalentReward(): void`、`openRlwRunSummary(options): void`

> 注：弹窗 `options` 类型复用纯数据/回调结构，避免引入任何 `Ui_*`、`GamePanels_*`、`Egret_*` 类型；未注册 handler 时安全 no-op（不抛错）。

#### 2) `src/uiBridges/WarUiBridge.ts`（战局异步演出桥，0 UI 依赖）
定义 `WarUiBridgeHandler` 与 `setHandler(...)` / `resetHandler()`，暴露以下 Promise 化接口（未注册时全部立即 `Promise.resolve()`）：
- `showBeginTurn(options): Promise<void>`（对应原 `BwBeginTurnPanel` 回合开始横幅）
- `showCaptureProgress(options): Promise<void>`（对应原 `BwCaptureProgressPanel` 占领/建造进度条）
- `showBigDialogue(options): Promise<void>`（对应原 `BwBigDialoguePanel` 大立绘对话）
- `showSmallDialogue(options): Promise<void>`（对应原 `BwSmallDialoguePanel` 小对话框）

> 说明：`AutoWarOpManager` 的战局结算流程直接组合 `AppUiBridge`（`showAlert` / `showConfirm` / `openBlock` / `closeBlock` / `showToast`）与导航方法（`Helpers_GameFlow` / `AppSessionController`），无需单独为每种结算模式再堆叠冗余 Bridge 方法。

#### 3) `src/uiBridges/LegacyUiBridgeAdapter.ts`（旧 Egret UI 适配层）
唯一允许把 `AppUiBridge` 与 `WarUiBridge` 绑定到 `FloatText` / `GamePanels_Manager` / `GamePanels_Dict` 的适配模块，提供 `install(): void`，在 `GameFlow.doStartGame(...)` 初始化阶段调用一次。

### 3.3 `KbManager` 输入守卫与阻塞栈设计
在 `src/keyboard/KbManager.ts` 中新增/升级以下能力：
1. **可编辑目标守卫**：`_onKeyDown` / `_onKeyUp` 检查 `e.target`，若命中 `INPUT` / `TEXTAREA` / `SELECT` 或 `isContentEditable` 元素，跳过 `Ctrl+S` / `Alt+Space` 的默认行为拦截且不向游戏监听器派发按键。
2. **输入法合成态守卫**：`e.isComposing` 为 `true`（或 `key === "Process"`）时直接放行，避免中文/日文选词触发快捷键。
3. **窗口失焦清键**：监听 `window.addEventListener("blur", clearKeys)`，防止切窗/Alt+Tab 导致 `_allKeys` 卡键。
4. **嵌套模态阻塞栈**：
   - 新增 `pushBlocker(): () => void`（内部维护自增 token `Set` 或引用计数，返回的释放函数具备幂等性）；
   - 新增 `isBlocked(): boolean`；
   - 当 `isBlocked()` 为 `true` 时，`_onKeyDown` 跳过游戏热键派发与 `preventDefault`（`_onKeyUp` 仍清理已按下键集合，防止模态框打开期间松键造成卡键）。
5. **返回清理函数**：`addListener(...)` 返回 `() => void`（调用等价于 `deleteListener(callback, thisObject)`），同时保留现有 `deleteListener(...)` 兼容全部旧组件。

### 3.4 状态驱动战局 HUD（`ActionPlanner` + `BwWarHudCoordinator`）
1. `ActionPlanner` 与 `src/actionPlanners/states/*` 彻底移除 `GamePanels_Manager`、`GamePanels_Dict`、`FloatText` 导入：
   - 将原 `generateOpenDataForUnitActionsPanel` 整理为 `ActionPlanner` 的纯领域公开方法 `getUnitActionDataList()`（或 `getDataForUnitActionsPanel()`），其中需确认或报错的动作回调改调 `AppUiBridge.showConfirm` / `AppUiBridge.showToast`。
   - `ChoosingTileProductionTarget` 不再直接打开 `BwProduceUnitPanel`；在进入该状态时于 `ActionPlanner` 上记录当前生产格 `gridIndex`（或明确暴露 `getTileProductionGridIndex()`，退出状态时清空），通过既有 `ActionPlannerStateSet`（payload 为 `{ war, prevStateId, stateId }`，覆盖 `ChoosingUnitAction -> ChoosingUnitAction` 与 `ChoosingTileProductionTarget -> ChoosingTileProductionTarget` 等同状态重入）通知外部。
   - `ChoosingUnitAction` 不再直接调用 `GamePanels_Manager.closePanel(BwUnitActionsPanel)`，同样交由外部协调器响应状态变更关闭。
2. 新增 `src/baseWar/view/BwWarHudCoordinator.ts`：
   - 启动时 `init()` 订阅 `ActionPlannerStateSet`（以及场景切换/战局卸载事件 `AppSceneChanged`）；
   - 仅当战局属于 `HrwWar` / `MpwWar` / `RwWar` / `SinglePlayerWars_War`（明确排除 `MeWar` 与 `TwWar`）时：
     - `stateId === ChoosingUnitAction` → 打开 `BwUnitActionsPanel`，否则关闭；
     - `stateId === ChoosingUnitMovePath || ChoosingUnitAttackTarget` → 打开 `BwDamagePreviewPanel`，否则关闭；
     - `stateId === ChoosingTileProductionTarget` → 使用当前目标 `gridIndex` 打开 `BwProduceUnitPanel`，否则关闭（接管后应移除 `BwProduceUnitPanel` 自身对 `ActionPlannerStateSet` 调用 `closePanel()` 的监听）；
   - 离开战局场景时确保统一关闭以上 3 个面板。

### 3.5 `Helpers_GameFlow` 三层拆分设计
1. **纯状态会话/场景控制器**：新增 `src/appSessions/Types.ts` 与 `src/appSessions/AppSessionController.ts`（0 UI 依赖）：
   - 定义强类型判别联合 `AppSceneState`：
     - `Boot`
     - `Login`
     - `Lobby`
     - `MultiPlayerWar`（`{ war }`）
     - `SinglePlayerWar`（`{ war }`）
     - `ReplayWar`（`{ war }`）
     - `HalfwayReplayWar`（`{ war }`）
     - `MapEditorWar`（`{ war }`）
     - `SubPage`（覆盖 `MpwMyWarList`、`SpmWarList`、`RwReplayList`、`WwOngoingWars`、`McrRoomInfo`、`CcrRoomInfo`、`MfrRoomInfo`、`MfrCreateSettings`、`SrrCreateMapList`、`CampaignCreateMaps`、`RlwCampaignList`、`RlwCamp` 及各自强类型 payload）
   - 统一持有 `_currentScene`、`_hasOnceWentToLobby`、`unloadAllWars()`、`getOngoingWar()`、6 种 War 的装卸、BGM 切换、网络建连/断开/登录/静默登录/登出/配置版本恢复回调；
   - 在 `Notifications_Mapping` 中新增 `"AppSceneChanged"` 事件（payload：`{ prevScene: AppSceneState; nextScene: AppSceneState }`），每次场景切换时派发。
2. **旧场景 UI 协调器**：新增 `src/gamePanels/LegacySceneUiCoordinator.ts`：
   - 监听 `"AppSceneChanged"`（或提供同步订阅钩子），执行原 `GameFlow.ts` 中硬编码的 `GamePanels_Manager.closeAllPanelsExcept(...)` 与 `openPanel(...)` 编排逻辑。
3. **兼容门面层**：保留 `src/helpers/GameFlow.ts` 的全部对外导出签名不变（`startGame`、`gotoLogin`、`gotoLobby`、`gotoMultiPlayerWar`、`gotoReplayWar`、`gotoHalfwayReplayWar`、`gotoSinglePlayerWar`、`gotoMapEditorWar`、`gotoMyWarListPanel`、`gotoRwReplayListPanel`、`gotoWatchWarListPanel`、`gotoMcrRoomInfoPanel`、`gotoCcrRoomInfoPanel`、`gotoMfrRoomInfoPanel`、`gotoMfrCreateSettingsPanel`、`gotoSrrCreateMapListPanel`、`gotoCampaignCreateMapsPanel`、`gotoRlwCampaignListPanel`、`gotoRlwCampPanel`、`unloadAllWarsAndOpenCommonPanels`、`getOngoingWar`、`checkAndCreateSimulation`、`checkAndCreateMultiFreeWar`）：
   - 在 `doStartGame(...)` 中完成 `LegacyUiBridgeAdapter.install()`、`BwWarHudCoordinator.init()`、`LegacySceneUiCoordinator.init()` 装配；
   - 场景跳转转发至 `AppSessionController`；
   - 全局错误弹窗、断线弹窗、地图编辑器槽位/战争规则选择弹窗等统一改走 `AppUiBridge`。

---

## 4. 分批实施计划

阶段 B 分为 **3 个独立批次** 推进，每批完成后运行验证并做聚焦人工冒烟，确认无误再进入下一批。

---

### 第 1 批：`UiBridge` 基础设施、`KbManager` 守卫、普通业务 Model/Provider 清理与 `warEvents` 编辑器分发表搬迁（约 18~20 个文件）

#### 4.1 搭建 `UiBridge` 与旧 UI 适配器
- 新增 `src/uiBridges/AppUiBridge.ts`（0 UI 依赖，含安全 Headless 默认值）。
- 新增 `src/uiBridges/WarUiBridge.ts`（0 UI 依赖，异步演出默认立即 `Promise.resolve()`）。
- 新增 `src/uiBridges/LegacyUiBridgeAdapter.ts`，将两个桥连接到 `FloatText` / `GamePanels_Manager` / `GamePanels_Dict`。
- 在 `src/internal.ts` 中按依赖顺序导出上述 3 个模块，并在 `src/helpers/GameFlow.ts` 启动流程中早于各 Model `init()` 调用 `UiBridges_LegacyUiBridgeAdapter.install()`。

#### 4.2 升级 `src/keyboard/KbManager.ts`
- 按 3.3 节实现：可编辑目标检测、`isComposing` 守卫、`window.blur` 清键、`pushBlocker()` / `isBlocked()` 嵌套阻塞栈、`addListener()` 返回 `unsubscribe`（兼容保留 `deleteListener`）。
- 做好 Node VM 环境下的 `document` / `window` 判空兜底。

#### 4.3 清理 12 个业务 Model / Provider 文件
全部移除 `GamePanels_Manager`、`GamePanels_Dict`、`FloatText` 导入并改走 `AppUiBridge`：
1. `src/timer/TimerModel.ts`：L118/L120 `FloatText.show` → `AppUiBridge.showToast`。
2. `src/sounds/SoundPlayer.ts`：L120 `FloatText.show` → `AppUiBridge.showToast`。
3. `src/users/Model.ts`：L720/L722/L724 `FloatText.showLang` → `AppUiBridge.showToastLang`。
4. `src/chat/Provider.ts`：6 处 `GamePanels_Manager.getRunningPanel(ChatPanel)` → `AppUiBridge.isChatPanelOpen()`，`FloatText.show` → `AppUiBridge.showToast`。
5. `src/lobby/model/LobbyModel.ts`：将纯 UI 模式切换弹窗函数 `openMultiPlayerModePanel`（L101~L147）搬迁至 `src/lobby/view/` 下（如 `LobbyModePanelHelpers.ts`，更新对应调用方），让 `LobbyModel.ts` 回归纯红点/业务模型。
6. `src/coopCustomRoom/model/CcrModel.ts`：2 处 `CommonChooseCoAndColorPanel` → `AppUiBridge.chooseCoAndColor`。
7. `src/multiCustomRoom/model/McrModel.ts`：2 处 `CommonChooseCoAndColorPanel` → `AppUiBridge.chooseCoAndColor`。
8. `src/multiFreeRoom/model/MfrModel.ts`：2 处 `CommonChooseCoAndColorPanel` → `AppUiBridge.chooseCoAndColor`。
9. `src/rogueLike/mains/Provider.ts`：`CommonBlockPanel` / `CommonAlertPanel` 及 3 个 RLW 流程弹窗（`RlwPostBattleConfirmPanel`、`RlwTalentRewardPanel`、`RlwRunSummaryPanel`）全部改走 `AppUiBridge`。
10. `src/singlePlayerMode/model/SpmModel.ts`：4 处 `FloatText.show` → `AppUiBridge.showToast`。
11. `src/multiPlayerWar/model/MpwModel.ts`：`CommonConfirmPanel` / `CommonBlockPanel` / `CommonAlertPanel` / `FloatText.showLang` 全部改走 `AppUiBridge`。
12. `src/replayWar/model/RwWarBase.ts`：2 处 `FloatText.show` → `AppUiBridge.showToast`。

#### 4.4 搬迁 `warEvents` 纯编辑器弹窗分发表
- 新增 `src/warEvent/view/WeModifyPanelHelpers.ts`（在 `src/internal.ts` 中导出，置于 `GamePanels_Dict` 之后）：
  - 原样迁入 `src/warEvents/actions/utils/Common.ts` 的 `openActionModifyPanel`（L253）；
  - 原样迁入 `src/warEvents/conditions/utils/Common.ts` 的 `openConditionModifyPanel`（L153）。
- 清理 `src/warEvents/actions/utils/Common.ts` 与 `src/warEvents/conditions/utils/Common.ts` 中不再需要的 `GamePanels_Manager`、`GamePanels_Dict` 及所有 `Wea*Panel` / `Wec*Panel` 引用。
- 更新 `src/warEvent/view/` 下的 3 个调用方：
  - `src/warEvent/view/WeActionTypeListPanel.ts`（L107）
  - `src/warEvent/view/WeCommandPanel.ts`（L691、L811）
  - `src/warEvent/view/WeConditionTypeListPanel.ts`（L131）

#### 4.5 第 1 批验收标准
- 新增聚焦单测：
  - `tests/kb-manager.test.mjs`（覆盖可编辑元素拦截、`isComposing`、`blur` 清键、`pushBlocker()` 嵌套释放、返回 `unsubscribe`）；
  - `tests/ui-bridges.test.mjs`（覆盖 Headless 默认安全 no-op / Promise 立即 resolve、handler 注册/覆盖/重置）；
- `npm run check`、`npm run build`、`npm test` 全部通过且无挂起；
- 人工浏览器冒烟：
  1. 登录/登出/断线重连提示文案正常；
  2. 大厅切换多人模式弹窗与红点显示正常；
  3. 聊天未打开时收到新消息弹 Toast，聊天打开时不弹 Toast；
  4. 多人房间（MCR/CCR/MFR）选择 CO 与颜色正常；
  5. Roguelike 验证遮罩/报错/结算弹窗流转正常；
  6. 地图编辑器中打开任意事件动作与条件编辑弹窗正常。

---

### 第 2 批：战棋核心引擎解耦（`ActionPlanner` + `warOperations` + `warEvents` 剧情对话 + `BwWarHudCoordinator`）（约 18 个文件）

> **前置条件**：第 1 批已验收通过。

#### 4.6 解耦 `src/warOperations/executors/utils/` 下 10 个执行器
- **仅 Toast（7 个文件）** → 改用 `AppUiBridge.showToast`：
  - `PlayerClaimTalentDraw.ts`
  - `PlayerOpenTalentDraw.ts`
  - `PlayerSurrender.ts`
  - `PlayerVoteForDraw.ts`
  - `SystemCallWarEvent.ts`
  - `SystemEndWar.ts`
  - `SystemHandleBootPlayer.ts`
- **异步阻塞演出（3 个文件）** → 改用 `WarUiBridge`（配合 `AppUiBridge.showToast`）：
  - `SystemBeginTurn.ts`：`BwBeginTurnPanel` → `await WarUiBridge.showBeginTurn(...)`，回放跳过横幅分支改 `AppUiBridge.showToast(...)`；
  - `UnitBuildTile.ts`：`BwCaptureProgressPanel` → `await WarUiBridge.showCaptureProgress(...)`；
  - `UnitCaptureTile.ts`：`BwCaptureProgressPanel` → `await WarUiBridge.showCaptureProgress(...)`。

#### 4.7 解耦剧情对话动作（2 个文件）
- `src/warEvents/actions/utils/BigDialogueSimple.ts`：`BwBigDialoguePanel` → `await WarUiBridge.showBigDialogue(...)`；
- `src/warEvents/actions/utils/SmallDialogueSimple.ts`：`BwSmallDialoguePanel` → `await WarUiBridge.showSmallDialogue(...)`。

#### 4.8 解耦 `src/warOperations/AutoWarOpManager.ts`
- 将 `checkAndEndWar` 中全部 19 处 `CommonConfirmPanel` / `CommonAlertPanel` / `CommonBlockPanel` / `FloatText.showLang` 改走 `AppUiBridge`。
- 严格保留所有战局分支逻辑（SFW 返回多人战局及取消回滚、Roguelike 胜利校验/读档/重开/放弃、平局、无人类玩家、战败、SRW 结算与提交校验、Campaign 结算与最高分校验、普通胜利）。

#### 4.9 解耦 `ActionPlanner` 并新增 `BwWarHudCoordinator`
- `src/actionPlanners/ActionPlanner.ts`：
  - 移除 `GamePanels_Manager`、`GamePanels_Dict`、`FloatText` 导入；
  - 行动项中确认框（合流、发动 CO 技能、有其他行动时待机）改走 `AppUiBridge.showConfirm`；生产材料/容量/资金/上限不足提示改走 `AppUiBridge.showToast`；
  - 将 `generateOpenDataForUnitActionsPanel(this)` 整理为纯领域公开方法，供协调器与未来 React HUD 读取；
  - 记录并暴露当前生产目标格（供 `ChoosingTileProductionTarget` 状态使用）。
- `src/actionPlanners/states/ChoosingTileProductionTarget.ts`：移除 `GamePanels_Manager` / `GamePanels_Dict`，不再直接打开 `BwProduceUnitPanel`。
- `src/actionPlanners/states/ChoosingUnitAction.ts`：移除 `GamePanels_Manager` / `GamePanels_Dict`，不再直接关闭 `BwUnitActionsPanel`。
- 新增 `src/baseWar/view/BwWarHudCoordinator.ts`（在 `src/internal.ts` 导出并放在 `GamePanels_Dict` 之后）：
  - 在 `GameFlow.doStartGame(...)` 初始化；
  - 监听 `ActionPlannerStateSet`（及战局切换/卸载），严格按 3.4 节开关 `BwUnitActionsPanel`、`BwDamagePreviewPanel`、`BwProduceUnitPanel`（确保 `MeWar` 与 `TwWar` 不打开前两者）。

#### 4.10 第 2 批验收标准
- `npm run check`、`npm run build`、`npm test` 全部通过且无挂起（重点关注 `outer-war-executors.test.mjs`、`roguelike-*.test.mjs`、`single-player-dual-wars.test.mjs`）；
- 人工浏览器战局冒烟：
  1. 单人/多人/回放战局中点击单位：行动菜单正常弹出与关闭，合流/CO 技能/待机确认弹窗正常；
  2. 移动路径与攻击目标选择时，伤害预览面板正常弹出与关闭；
  3. 点击我方工厂/空港/港口：造兵面板弹出并对应正确格子，切换状态/取消后正确关闭；
  4. 地图编辑器与测试战局中不误弹行动菜单/伤害预览；
  5. 回合开始横幅、占领/建造进度条、剧情大小对话框均正常阻塞等待后继续执行；
  6. 投降/求和/战局结束结算弹窗（含 SRW/Campaign/RLW/SFW）均正常。

---

### 第 3 批：`Helpers_GameFlow` 三层拆分 + 全面 AST 防回流守卫与单测

> **前置条件**：第 2 批已验收通过。

#### 4.11 `Helpers_GameFlow` 三层拆分
- 新增 `src/appSessions/Types.ts`：定义强类型 `AppSceneState` 判别联合与子页面 payload 类型（0 UI 依赖）。
- `src/notifications/Mapping.ts`（或现有映射文件）：新增 `"AppSceneChanged"` 通知事件，payload 为 `{ prevScene: AppSceneState; nextScene: AppSceneState }`。
- 新增 `src/appSessions/AppSessionController.ts`（0 UI 依赖）：迁入会话状态、6 种 War 装卸、`getOngoingWar()`、BGM 切换、网络重连与登录/登出/静默登录恢复逻辑，所有提示与弹窗意图走 `AppUiBridge`。
- 新增 `src/gamePanels/LegacySceneUiCoordinator.ts`：订阅 `"AppSceneChanged"`，承接原 `GameFlow.ts` 中的全部 `GamePanels_Manager.closeAllPanelsExcept(...)` / `openPanel(...)` 面板编排。
- 精简 `src/helpers/GameFlow.ts` 为薄兼容门面：
  - 保留全部现有导出函数与参数签名（零改动 40+ 旧面板）；
  - 启动期完成 `UiBridges_LegacyUiBridgeAdapter.install()`、`BaseWar_View_BwWarHudCoordinator.init()`、`GamePanels_LegacySceneUiCoordinator.init()` 装配；
  - 其余导航函数转发 `AppSessions_AppSessionController`，通用弹窗走 `AppUiBridge`。

#### 4.12 单元测试与全面 AST 防回流守卫
- 新增 `tests/app-session-controller.test.mjs`：纯 Node 环境下测试 `AppSceneState` 切换、`AppSceneChanged` 派发顺序、War 互斥卸载与断线重连恢复分支（无需 Egret Stage）。
- 新增 `tests/domain-ui-boundary.test.mjs`（保持与 `tests/infra-egret-boundary.test.mjs` 同样严格的 TypeScript AST 扫描与非空覆盖断言）：
  - 静态断言以下模块**严禁导入或引用任何 `GamePanels_*`、`FloatText`（含 `*_FloatText`）、`Ui_*`（注：`UiBridges_*` 自身允许除外）、`Egret_*`**：
    - `src/appSessions/**`
    - `src/uiBridges/AppUiBridge.ts`
    - `src/uiBridges/WarUiBridge.ts`
    - `src/warOperations/**`
    - `src/warEvents/**`
    - `src/timer/**`
    - `src/sounds/**`（沿用既有 `src/sounds/panels/` 2 个旧面板白名单）
    - `src/users/Model.ts`
    - `src/chat/Provider.ts`
    - `src/lobby/model/**`
    - `src/coopCustomRoom/model/**`
    - `src/multiCustomRoom/model/**`
    - `src/multiFreeRoom/model/**`
    - `src/rogueLike/mains/Provider.ts`
    - `src/singlePlayerMode/model/**`
    - `src/multiPlayerWar/model/**`
    - `src/replayWar/model/**`
    - `src/keyboard/**`
  - 静态断言 `src/actionPlanners/ActionPlanner.ts` 与 `src/actionPlanners/states/**` **严禁导入或引用 `GamePanels_*`、`FloatText`**（保留 `ActionPlannerPanel.ts` 与 `ActionPlannerView.ts` 属视图层豁免）。
  - 注意：`src/helpers/GameFlow.ts` 门面仅在启动装配处引用 `UiBridges_LegacyUiBridgeAdapter`、`BaseWar_View_BwWarHudCoordinator` 与 `GamePanels_LegacySceneUiCoordinator`，**严禁**直接引用 `GamePanels_Manager` / `GamePanels_Dict` / `FloatText`。

#### 4.13 第 3 批验收标准
- `npm run check`、`npm run build`、`npm test` 全量通过且无挂起；
- `tests/domain-ui-boundary.test.mjs` 绿灯通过；
- 人工浏览器完整冒烟：
  1. 启动 → 登录 → 大厅 → 各列表页/房间信息页 → 返回大厅；
  2. 进入全部 5 类战局场景（多人战/单人战/回放/中途回放/地图编辑器）及互切卸载；
  3. 断线重连后自动恢复登录与多人战局/Roguelike 同步；
  4. 在登录/大厅/战局中触发全局错误面板（或模拟），确认正常弹错且无重复绑定。

---

## 5. 新会话开箱即用提示语（Prompt 模板）

### Prompt 1：启动第 1 批（`UiBridge` + `KbManager` + 业务 Model/Provider + `warEvents` 搬迁）

```text
请阅读 AGENTS.md 与 docs/architecture/phase-b-domain-ui-decoupling.md，严格按照文档执行【阶段 B - 第 1 批】（4.1 ~ 4.5 节）。

约束要求：
1. 本次只做第 1 批，不要提前修改第 2 批的战棋核心引擎（ActionPlanner / warOperations / 剧情对话）和第 3 批的 GameFlow 三层拆分，也不要改动后端、CommonProto.proto 或引入 React/Tailwind。
2. 所有新增与修改模块必须符合 src/internal.ts 单入口与依赖顺序规范；AppUiBridge 与 WarUiBridge 必须提供安全的 Headless 默认实现（异步演出默认立即 Promise.resolve()）。
3. 搬迁 openActionModifyPanel / openConditionModifyPanel 到 src/warEvent/view/WeModifyPanelHelpers.ts 时保持逻辑原封不动，并更新 3 个调用方；将 LobbyModel.openMultiPlayerModePanel 迁至 src/lobby/view/。
4. 完成后补充 tests/kb-manager.test.mjs 与 tests/ui-bridges.test.mjs，运行 npm run check、npm run build 和全量 npm test 全部通过后汇报修改清单、验证结果及人工冒烟要点。
```

### Prompt 2：启动第 2 批（战棋核心引擎解耦 + `BwWarHudCoordinator`）

```text
第 1 批已验收通过。请阅读 AGENTS.md 与 docs/architecture/phase-b-domain-ui-decoupling.md，严格按照文档执行【阶段 B - 第 2 批】（4.6 ~ 4.10 节）。

约束要求：
1. 解耦 src/warOperations/executors/utils/ 下 10 个执行器、BigDialogueSimple / SmallDialogueSimple、AutoWarOpManager、ActionPlanner、ChoosingTileProductionTarget 与 ChoosingUnitAction，移除这些文件中对 GamePanels_Manager / GamePanels_Dict / FloatText 的全部依赖。
2. 新增 src/baseWar/view/BwWarHudCoordinator.ts 监听 ActionPlannerStateSet 同步开关 BwUnitActionsPanel、BwDamagePreviewPanel、BwProduceUnitPanel，确保 MeWar/TwWar 不误弹面板且 BwProduceUnitPanel 收到正确的 gridIndex。
3. 严格保持 AutoWarOpManager 中全部战局结算分支与 SFW 返回多人战局取消回滚逻辑等价；不要改动第 3 批的 GameFlow 三层拆分。
4. 完成后运行 npm run check、npm run build 和全量 npm test（确认无挂起），汇报修改清单、验证结果及战局冒烟要点。
```

### Prompt 3：启动第 3 批（`GameFlow` 三层拆分 + 全面 AST 防回流守卫）

```text
第 2 批已验收通过。请阅读 AGENTS.md 与 docs/architecture/phase-b-domain-ui-decoupling.md，严格按照文档执行【阶段 B - 第 3 批】（4.11 ~ 4.13 节）。

约束要求：
1. 将 src/helpers/GameFlow.ts 拆分为纯状态 AppSessions_AppSessionController（+ Types + Notifications_Mapping 中新增 "AppSceneChanged"）、旧面板编排 GamePanels_LegacySceneUiCoordinator，以及保留全部现有导出签名的薄门面 Helpers_GameFlow（不批量修改 40+ 旧面板调用点）。
2. 新增 tests/app-session-controller.test.mjs 与 tests/domain-ui-boundary.test.mjs（严格 AST 扫描，包含非空覆盖断言），确保已清理的业务域与战棋核心模块严禁回流 GamePanels_* / FloatText / Ui_* / Egret_*（精确豁免 ActionPlannerPanel/ActionPlannerView 与 src/sounds/panels/ 既有 2 个旧面板）。
3. 完成后运行 npm run check、npm run build 和全量 npm test 全部通过且无挂起，汇报修改清单、验证结果及最终回归冒烟要点。
```
