# React 迁移前 P0 前置重构实施方案（纯前端无头核心与边界清零）

## 1. 背景与目标（Scope & Non-Goals）

### 1.1 目标
在引入 React + Tailwind 之前，先完成**零 UI 改动、零运行时行为变化**的纯前端地基重构，使客户端的业务模型、应用引导和场景导航彻底脱离 Egret 与旧面板体系（`GamePanels` / `FloatText` / `Ui_*`），并用 AST 自动化测试将边界永久锁死。

完成后：
- 所有非棋盘业务层（`*Model.ts`、`*Provider.ts`、`*Gateway.ts`、`*Proxy.ts`、`src/appSessions/`、`src/auxiliaryTypes/`、`src/lang/`、`src/warSettings/`、`src/warOperations/`、`src/coSkills/`、`src/warRules/`、`src/warEvents/`、`src/helpers/GameFlow.ts`、`src/helpers/Compatibility.ts`、`src/graphics/Utils.ts`、`src/mapEditors/models/MeDrawer.ts`、`src/replayWar/Types.ts`）实现 **0 `Egret_*`、0 旧 UI 依赖**。
- `AppSessions_AppCore.bootstrap()` 可在无 Egret / 无 `Stage` / 无 `ResManager` 的 Node VM 环境中独立启动与测试。
- 所有场景切换统一收口至 `AppSessions_SceneStore`（`getSnapshot()` + `subscribe()`），`Helpers_GameFlow` 退化为纯业务/导航门面，将来接 React 时只需替换 UI 适配层。

### 1.2 明确不在本阶段范围内（Non-Goals）
以下工作延后至后续阶段，不在 P0 中实施：
- 安装或引入 React / Tailwind / 路由库。
- 后端与协议改造（`CommonProto.proto` 新增 `requestId`、`Twgs.MainServer` 透传、列表去 N+1、地图静态缩略图等）。
- `src/baseWar/model/` 主动实例化 `WarView` / `FieldView` / `CursorView` 等棋盘视图的创建反转。
- 拆分 1,250 行的 `src/internal.ts` 为 `coreInternal.ts`。
- 修改全局浏览器交互行为（`index.html` 的 `html, body { touch-action: none }`、`Compatibility.ts` 的全局 `contextmenu` 阻止与 `popstate` 返回提示）。P0 期间严格保持现有运行时行为不变。
- 修改 `src/assets/resource/AllSkins.json`、`.exml` 或任何生成产物。

---

## 2. 总体架构与目录落点（方案 A）

复用仓库现有的空目录 `src/appSessions/` 存放零 Egret / 零 UI 的应用引导与场景状态，Egret 宿主放在 `src/stages/`，旧 UI 适配放在 `src/uiBridges/`，与仓库现有命名风格（复数 camelCase 目录）和 AST 前缀护栏保持一致。

```mermaid
flowchart TD
    Main["src/Main.ts (入口编排)"] --> EgretHost["Stages_EgretHost\n(src/stages/EgretHost.ts)"]
    Main --> LegacyShell["UiBridges_LegacyUiShell\n(src/uiBridges/LegacyUiShell.ts)"]
    Main --> AppCore["AppSessions_AppCore\n(src/appSessions/AppCore.ts)"]

    EgretHost --> StageMgr["Stages_StageManager"]
    EgretHost --> ResMgr["ResManager"]
    EgretHost --> FrameScheduler["Helpers_FrameScheduler"]

    LegacyShell --> BridgeAdapter["UiBridges_LegacyUiBridgeAdapter"]
    LegacyShell --> PanelSync["UiBridges_LegacyScenePanelSync\n(src/uiBridges/LegacyScenePanelSync.ts)"]
    LegacyShell --> HudCoord["BaseWar_View_BwWarHudCoordinator"]
    LegacyShell --> SizerHelpers["Ui_Utils_UiSizerHelpers"]

    AppCore --> SceneStore["AppSessions_SceneStore\n(src/appSessions/SceneStore.ts)"]
    AppCore --> GameFlow["Helpers_GameFlow\n(零 UI 门面)"]
    GameFlow --> SceneStore
    PanelSync -->|subscribe| SceneStore
    PanelSync --> GamePanels["GamePanels_Manager / Dict"]

    AppCore --> AppUiBridge["UiBridges_AppUiBridge"]
    GameFlow --> AppUiBridge
    BridgeAdapter -.实现.-> AppUiBridge

    Models["各业务 *Model / *Provider"] --> PureDto["WarSettings_PageDataTypes\nReplayWar_Types"]
    Views["CommonWar*Page / RwReplayListPanel"] --> PureDto
```

### 新增 / 主要变动文件清单

| 文件路径 | 层级约束 | 职责 |
| :--- | :--- | :--- |
| `src/warSettings/PageDataTypes.ts` | 零 Egret / 零 UI | 公共战局设置页纯数据 DTO |
| `src/replayWar/Types.ts` | 零 Egret / 零 UI | `ReplayListOpenData` 纯数据 DTO |
| `src/ui/types/UiListener.ts` | 旧 UI 专属 | 承接从 `AuxiliaryTypes.ts` 迁出的 `UiListener` |
| `src/appSessions/SceneTypes.ts` | 零 Egret / 零 UI | `AppScene` 判别联合类型与 `AppSceneSnapshot` |
| `src/appSessions/SceneStore.ts` | 零 Egret / 零 UI | 场景状态存储（`getSnapshot` / `setScene` / `subscribe` / `reset`） |
| `src/appSessions/AppCore.ts` | 零 Egret / 零 UI | 无头核心启动编排与 `isRendererReady` 门控 |
| `src/stages/EgretHost.ts` | Egret 宿主 | `WebPlayer` 获取、`checkIsWebGl`、帧驱动、Stage/ResManager 初始化与主资源加载 |
| `src/uiBridges/LegacyScenePanelSync.ts` | 旧 UI 适配器 | 订阅 `SceneStore` 并映射为 `GamePanels_Manager` 开关序列 |
| `src/uiBridges/LegacyUiShell.ts` | 旧 UI 适配器 | 统一安装 `LegacyUiBridgeAdapter`、`LegacyScenePanelSync`、`BwWarHudCoordinator`、`UiSizerHelpers` |

---

## 3. 分批实施方案（4 个可独立提交与验证的 Batch）

### Batch 1：P0-A1 — 剥离 View DTO 并清零非 View 层的 `FloatText` / `Egret_*` 残留

#### 1.1 抽离纯 DTO，断开 8 个 Model/Provider 与 `GameFlow` 对 View 层的反向依赖
1. **新建 `src/warSettings/PageDataTypes.ts`**，定义并导出以下纯数据类型（不继承 `Ui_Types_UiListItemData.UiListItemData`）：
   - `WarBasicSettingsItemData`（对应 `CommonWarBasicSettingsPage.ts` 中 `DataForSettingsRenderer` 的业务字段：`settingsType`, `currentValue`, `instanceWarRule`, `gameConfig`, `warEventFullData`, `callbackOnModify`）
   - `WarBasicSettingsPageData = { dataArrayForListSettings: WarBasicSettingsItemData[] } | null`
   - `WarAdvancedSettingsPageData`（`canModify`, `instanceWarRule`, `gameModeId`, `gcData`, `| null`）
   - `WarPlayerInfoPageData`（`gameConfig`, `playersCountUnneutral`, `enterTurnTime`, `roomOwnerPlayerIndex`, `isReplay`, `playerInfoArray`, `callbackOnAddDummy`, `callbackOnChangeDummy`, `callbackOnExitRoom`, `callbackOnDeletePlayer`, `| null`）
   - `WarMapInfoPageData`（`warInfo?`, `mapInfo?`, `| null`）
2. **新建 `src/replayWar/Types.ts`**，定义并导出：
   - `ReplayListOpenData`（`filter`, `usePreviousFilter`, `usePreviousPageIndex`）
3. **保留视图层兼容别名**：
   - 4 个 `src/common/view/CommonWar*Page.ts` 中保留 `export type OpenData = WarSettings_PageDataTypes.War*PageData`；在 `CommonWarBasicSettingsPage.ts` 内改为 `type DataForSettingsRenderer = WarSettings_PageDataTypes.WarBasicSettingsItemData & Ui_Types_UiListItemData.UiListItemData`。
   - `src/replayWar/view/RwReplayListPanel.ts` 中保留 `export type OpenData = ReplayWar_Types.ReplayListOpenData`。
4. **替换以下 9 个文件的 `import type` 引用**为纯 DTO：
   - `src/autoTourneys/rooms/Provider.ts`
   - `src/coopCustomRoom/model/CcrModel.ts`
   - `src/multiCustomRoom/model/McrModel.ts`
   - `src/multiFreeRoom/model/MfrModel.ts`
   - `src/multiMatchRoom/model/MmrModel.ts`
   - `src/multiPlayerWar/model/MpwModel.ts`
   - `src/multiRankRoom/model/MrrModel.ts`
   - `src/watchWar/model/WwModel.ts`
   - `src/helpers/GameFlow.ts`（`gotoRwReplayListPanel` 参数类型改为 `ReplayWar_Types.ReplayListOpenData`）

#### 1.2 清零非 View 层 `FloatText` 直调
全部替换为 `UiBridges_AppUiBridge.showToast` / `UiBridges_AppUiBridge.showToastLang`（并移除 `FloatText` 导入）：
- `src/mapEditors/models/MeDrawer.ts`（L302, L326, L350, L376, L402, L425, L448, L471, L1093, L1100，共 10 处）
- `src/helpers/Compatibility.ts`（L156 `popstate` 回调，以及删掉 L65 注释残留）
- `src/ResManager.ts`（L39 `loadMainRes` 失败提示）
- `src/helpers/GameFlow.ts`（L144–L147 `Networks_Manager.setFeedbackHandler` 4 处、L787、L857）

#### 1.3 清零非 View 层 `Egret_*` 引用
1. **迁出 `UiListener`**：
   - 新建 `src/ui/types/UiListener.ts`，移入 `export interface UiListener<TData = undefined>`。
   - 从 `src/auxiliaryTypes/AuxiliaryTypes.ts` 移除 `UiListener` 与 `type Egret_Egret`。
   - 更新唯一调用方 `src/baseWar/view/WarView.ts`（L77）。
2. **创建 `src/stages/EgretHost.ts` 初始切片**（Batch 3 再补充启动方法）：
   - 迁入 `WebPlayer` 类型、`initWebPlayer()`、`getWebPlayer()`（来自 `src/helpers/Compatibility.ts`）。
   - 迁入 `checkIsWebGl()`（来自 `src/graphics/Utils.ts`）。
   - 从 `src/helpers/Compatibility.ts` 移除 `Egret_Web` 导入与 `initWebPlayer()` 调用；从 `src/graphics/Utils.ts` 移除 `Egret_Egret` 导入。
   - 更新全部调用方：
     - `WebPlayer` / `getWebPlayer()`：`src/stages/StageManager.ts`（L56）、`src/helpers/PointerInput.ts`（L70, L116）
     - `checkIsWebGl()`：`src/ui/utils/UiHelpers.ts`（L33）、`src/users/views/UserLoginBackgroundPanel.ts`（L77）
   - 在 `src/helpers/GameFlow.ts` 调用 `Stages_StageManager.init(stage)` 之前临时调用 `Stages_EgretHost.initWebPlayer()`，保证 Batch 1 单独提交时行为 100% 等价。

#### 1.4 `src/internal.ts` 导出与验证
- 在 `src/internal.ts` 按依赖顺序注册：`WarSettings_PageDataTypes`、`ReplayWar_Types`、`Ui_Types_UiListener`、`Stages_EgretHost`（确保早于所有消费方）。
- 运行验证：`npm run check` 与 `npm test`。

---

### Batch 2：P0-B2 — 引入 `AppSceneStore` + `LegacyScenePanelSync`，清零 `GameFlow.ts` 的面板依赖

#### 2.1 新建 `src/appSessions/SceneTypes.ts`
使用判别联合类型完整覆盖 `GameFlow.ts` 的全部场景目标：

```ts
export type AppScene =
    | { readonly type: "Boot" }
    | { readonly type: "Login" }
    | { readonly type: "Lobby" }
    | { readonly type: "LobbyShell" }
    | { readonly type: "MultiPlayerWar";   readonly war: MultiPlayerWar_Model_MpwWar.MpwWar }
    | { readonly type: "SinglePlayerWar";  readonly war: SinglePlayerWars_War.War }
    | { readonly type: "ReplayWar";        readonly war: ReplayWar_Model_RwWar.RwWar }
    | { readonly type: "HalfwayReplayWar"; readonly war: HalfwayReplayWar_Model_HrwWar.HrwWar }
    | { readonly type: "MapEditorWar";     readonly war: MapEditor_Models_MeWar.MeWar }
    | { readonly type: "MpwMyWarList" }
    | { readonly type: "SpmWarList" }
    | { readonly type: "RwReplayList";       readonly openData: ReplayWar_Types.ReplayListOpenData }
    | { readonly type: "WatchWarList" }
    | { readonly type: "McrRoomInfo";        readonly roomId: number }
    | { readonly type: "CcrRoomInfo";        readonly roomId: number }
    | { readonly type: "MfrRoomInfo";        readonly roomId: number }
    | { readonly type: "MfrCreateSettings";  readonly roomCreator: MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator }
    | { readonly type: "SrrCreateMapList" }
    | { readonly type: "CampaignCreateMaps"; readonly campaignId: number }
    | { readonly type: "RlwCampaignList" }
    | { readonly type: "RlwCamp" };

export type AppSceneSnapshot = Readonly<{
    scene    : AppScene;
    revision : number;
}>;
```

> 说明：`LobbyShell` 对应 `LobbyStartPanel.ts` 调用 17 次的 `unloadAllWarsAndOpenCommonPanels()`，语义为“卸载所有战局并仅保留大厅公共壳面板（`BroadcastPanel`、`LobbyBackgroundPanel`、`LobbyTopRightPanel`）”。

#### 2.2 新建 `src/appSessions/SceneStore.ts`
导出以下接口：
- `getSnapshot(): AppSceneSnapshot`
- `getCurrentScene(): AppScene`
- `setScene(scene: AppScene): AppSceneSnapshot`
- `subscribe(listener: (snapshot: AppSceneSnapshot) => void): () => void`
- `reset(): void`

**核心不变量（必须满足）**：
1. 每次调用 `setScene(scene)` 都必须生成全新的不可变快照（`Object.freeze`），且 `revision` 单调递增（`+1`）。
2. **即使新旧 `scene.type` 相同，也必须同步（synchronously）通知所有订阅者**。原因：旧面板仍可能直接通过 `GamePanels_Manager` 打开子面板，重复进入 `Lobby` / `LobbyShell` / `RlwCamp` 时必须触发 `LegacyScenePanelSync` 关掉多余面板；且 `LobbyStartPanel.ts` 会在调用 `unloadAllWarsAndOpenCommonPanels()` 后立即同步调用 `openPanel(...)`，必须确保 `closeAllPanelsExcept` 先入队。

#### 2.3 新建 `src/uiBridges/LegacyScenePanelSync.ts`
- 导出 `install(): () => void`（幂等安装，重复调用不重复绑定，返回取消订阅函数）。
- 在订阅回调中用穷举 `switch (snapshot.scene.type)` 将每一个 `AppScene` 精确映射到原 `GameFlow.ts` 中的 `GamePanels_Manager.closeAllPanelsExcept(...)` + `GamePanels_Manager.openPanel(...)` 序列，包括：
  - `MfrCreateSettings`、`LobbyShell`、`MpwMyWarList`、`SpmWarList`、`RwReplayList`、`WatchWarList`、`McrRoomInfo`、`CcrRoomInfo`、`MfrRoomInfo`、`SrrCreateMapList`、`CampaignCreateMaps` 都先执行公共壳的 `closeAllPanelsExcept([BroadcastPanel, LobbyBackgroundPanel, LobbyTopRightPanel])` + 打开这三个面板，再打开各自目标面板。
  - `RlwCampaignList` 与 `RlwCamp` 的 `closeAllPanelsExcept` 例外列表中必须保留各自自身（`RlwCampaignListPanel` / `RlwCampPanel`），避免重复打开时闪关。

#### 2.4 重构 `src/helpers/GameFlow.ts`
1. 移除所有 `GamePanels_Dict`、`GamePanels_Manager`、`GamePanels_Types`、`FloatText`、`ReplayWar_View_RwReplayListPanel` 导入。
2. 所有 `goto*` 函数完成业务模型加载/卸载与 BGM 切换后，改为调用 `AppSessions_SceneStore.setScene(...)`。
3. `unloadAllWarsAndOpenCommonPanels()` 保留函数名给 17 处外部调用方，移除无人传参的 `extraPanelExceptions` 形参，内部卸载全部战局后调用 `AppSessions_SceneStore.setScene({ type: "LobbyShell" })` 并播放大厅 BGM。
4. 将 `GameFlow.ts` 中剩余的弹窗直调全部迁到现有 `UiBridges_AppUiBridge`：
   - `gotoMyWarListPanel(WarTypeId.Me)` → `chooseSingleMapEditorSlot`、`showAlert`、`showConfirm`
   - `_onMsgCommonServerDisconnect` → `showAlert`
   - `showErrorText` → `showError`
   - `checkAndCreateSimulation` / `checkAndCreateMultiFreeWar` → `chooseSingleNumber`、`showConfirm`、`showToast`
5. 保留全部既有导出签名，确保 43 处调用方无需改调用方式。

#### 2.5 单元测试与验证
- 在 `src/internal.ts` 注册 `AppSessions_SceneTypes`、`AppSessions_SceneStore`、`UiBridges_LegacyScenePanelSync`。
- 新增 `tests/app-scene-store.test.mjs`，覆盖：
  - 初始快照为 `{ type: "Boot" }` 与不可变性；
  - 同类型 `setScene` 依然递增 `revision` 并同步触发监听；
  - `subscribe` 返回的退订函数生效；
  - Mock `GamePanels_Manager` 验证 `LegacyScenePanelSync` 对 `Login`、`Lobby`、`LobbyShell`、`MultiPlayerWar`、`RlwCampaignList`、`RlwCamp`、`RwReplayList` 等场景的精确调用顺序（含 `Rlw*` 保留自身例外）。
- 运行验证：`npm run check` 与 `npm test`。

---

### Batch 3：P0-B1 — 无头启动拆分（`AppCore` + `EgretHost` + `LegacyUiShell`）

#### 3.1 新建 `src/appSessions/AppCore.ts`
零 Egret、零 `ResManager`、零 `StageManager`、零 `GamePanels` 依赖。

核心接口设计：
```ts
export interface AppCoreBootstrapOptions {
    initLangText?               : () => Promise<void>;
    onLangTextError?            : (error: unknown) => void;
    onBeforeFirstLoginScene?    : () => void;
    installGlobalErrorHandlers? : boolean;
    autoConnectNetwork?         : boolean;
    applyScreenOrientation?     : boolean;
}

export function bootstrap(options?: AppCoreBootstrapOptions): Promise<void>;
export function setRendererReady(isReady: boolean): void;
export function getIsRendererReady(): boolean;
export function resetForTest(): void;
```

职责（从 `GameFlow.doStartGame()` 迁移）：
1. 语言包初始化（默认调用 `Lang_CommonText.init()`；若失败则交由 `onLangTextError` 处理，不再在核心层硬编码操作 `#loadingTxt` DOM）。
2. 可选安装 `window.onerror` / `unhandledrejection`，错误转发给 `UiBridges_AppUiBridge.showError` 与 `Chat_Gateway.reqChatAddMessage`。
3. 调用 `Networks_Manager.checkAndOverrideGameVersion()`、`Keyboard_KbManager.init()`、`Helpers_Compatibility.init()`、注册 `_NET_EVENTS` 与 `_NOTIFY_EVENTS`（`NetworkConnected`、`MsgUserLogin`、`MsgUserLoginFailed`、`MsgUserSilentLogin`、`MsgUserSilentLoginFailed`、`MsgUserLogout`、`MsgCommonLatestConfigVersion`）。
4. `await Promise.all([LocalData_Storage.init(), LocalData_DeprecatedStorage.init()])`。
5. 若 `applyScreenOrientation !== false`，调用 `window.TW_APK_INJECT?.setScreenOrientation(LocalData_Storage.getScreenOrientation())`（`try/catch` 保护）。
6. `Lang_Utils.init()`、`GameConfigs_Gateway.init()`、`GameConfigs_Provider.init()`、`Networks_Manager.setFeedbackHandler(...)`（走 `UiBridges_AppUiBridge.showToast`）、若 `autoConnectNetwork !== false` 调用 `Networks_Manager.init()`。
7. 初始化全部领域 `Model` / `Proxy` / `Gateway` / `Provider`（与原 `GameFlow.doStartGame` L150–L187 保持严格一致）。
8. 调用 `onBeforeFirstLoginScene?.()`（由 `Main.ts` 用来移除 `#outLoadingLayer`），然后调用 `Helpers_GameFlow.gotoLogin()`。
9. **渲染就绪门控**：
   - 内部维护 `_isRendererReady` 与 `_hasOnceWentToLobby`，彻底移除对 `ResManager.checkIsLoadedMainResource()` 的依赖。
   - `_checkCanFirstGoToLobby()` 判定：`!_hasOnceWentToLobby && Users_Model.getIsLoggedIn() && _isRendererReady`。
   - `setRendererReady(true)`、`MsgUserLogin` / `MsgUserSilentLogin`、`MsgCommonLatestConfigVersion` 三处都会触发该判定，满足即调用 `Helpers_GameFlow.gotoLobby()`。

> 说明：`gotoLogin` / `gotoLobby` / 断线重连判断依赖 `_hasOnceWentToLobby` 时，由 `AppCore` 作为唯一状态源（可在 `AppCore` 内导出 `markEnteredLobby()` / `resetLoginFlow()` 或直接把登录/重连/登出监听器全部归口到 `AppCore`）。

#### 3.2 完善 `src/stages/EgretHost.ts`
在 Batch 1 已有 `WebPlayer` / `initWebPlayer()` / `getWebPlayer()` / `checkIsWebGl()` 基础上补齐：
- `installFrameDriver(): void`（将 `Helpers_FrameScheduler.setExternalFrameDriver` 绑定到 `Egret_Egret.startTick / stopTick`）
- `initStage(stage: Egret_Egret.Stage): Promise<void>`（依次执行 `initWebPlayer()` → `Stages_StageManager.init(stage)` → `await ResManager.init()`）
- `applyStageScale(scale: number): void`（封装 `Stages_StageManager.setStageScale(scale)`）
- `loadMainResources(): Promise<void>`（封装 `await ResManager.loadMainRes()`）

#### 3.3 新建 `src/uiBridges/LegacyUiShell.ts`
集中封装旧 UI 壳层安装：
- `install(): void`（幂等）：依次调用 `UiBridges_LegacyUiBridgeAdapter.install()`、`UiBridges_LegacyScenePanelSync.install()`、`BaseWar_View_BwWarHudCoordinator.init()`、`Ui_Utils_UiSizerHelpers.init()`。

#### 3.4 重构 `src/Main.ts` 并收尾 `src/helpers/GameFlow.ts`
1. `Main.ts` 入口调用 `Stages_EgretHost.installFrameDriver()` 并启动 `Egret_Egret.runEgret(...)`。
2. `Main._onAddedToStage()` 中按严格顺序编排（保持与原启动时序完全等价）：
   1. 注入 `onLangTextError`（沿用原 `#loadingTxt` Retry 按钮逻辑）与 `onBeforeFirstLoginScene`（移除 `#outLoadingLayer`）；
   2. 在 `AppCore` 完成语言包加载后、首次进入登录场景前，确保 `UiBridges_LegacyUiShell.install()` 已就绪（必须在任何 toast / error / `gotoLogin()` 触发前安装！）；
   3. `await Promise.all([AppCore.bootstrap(...), Stages_EgretHost.initStage(stage)])`（确保 `LocalData_Storage.init()` 完成后再调用 `Stages_EgretHost.applyStageScale(LocalData_Storage.getStageScale())`；若需要更直观的串行编排，也可让 `AppCore.bootstrap` 提供 `onStorageReady?: () => void` 或把 `initStage` 的 `ResManager.init()` 与 `LocalData_Storage.init()` 放进同一个 `Promise.all`）；
   4. `await Stages_EgretHost.loadMainResources()` 后调用 `AppSessions_AppCore.setRendererReady(true)`。
3. 从 `src/helpers/GameFlow.ts` 删除 `startGame(stage: Egret_Egret.Stage)`（已确认唯一调用方是 `Main.ts` L29）及 `Egret_Egret`、`ResManager`、`Stages_StageManager`、`Keyboard_KbManager`、`Helpers_Compatibility`、`Ui_Utils_UiSizerHelpers`、`UiBridges_LegacyUiBridgeAdapter`、`BaseWar_View_BwWarHudCoordinator` 等启动期导入。至此 `GameFlow.ts` 达到 **0 Egret / 0 UI / 0 ResManager / 0 Stages**。

#### 3.5 单元测试与验证
- 在 `src/internal.ts` 注册 `AppSessions_AppCore`、`UiBridges_LegacyUiShell`。
- 新增 `tests/app-core-bootstrap.test.mjs`，在 Node VM 中**不挂载 Egret / `Stage` / `ResManager`** 跑通 `AppCore.bootstrap()`，验证：
  - 未 `setRendererReady(true)` 时即使登录也不进入 `Lobby`；
  - 登录 + `setRendererReady(true)` 两个条件以任意顺序就绪时，恰好进入一次 `Lobby`；
  - 登出（`MsgUserLogout`）后回到 `Login` 并重置状态；
  - `initLangText` 失败时触发 `onLangTextError`。
- 运行验证：`npm run check`、`npm test`、`npm run build`。

---

### Batch 4：P0-A4 — 扩展 AST 边界护栏测试并全量回归验收

#### 4.1 升级 `tests/infra-egret-boundary.test.mjs`
在现有检查基础上扩大范围并增加 UI 禁令：
- **禁止标识符（严格按标识符边界/前缀匹配，禁止子串误杀）**：
  - Egret 禁令：`name.startsWith('Egret_')`
  - UI / 宿主禁令：
    - `name === 'FloatText' || name.endsWith('_FloatText')`
    - `name.startsWith('Ui_')`（**注意：不得误伤 `UiBridges_`**，即前缀必须是 `'Ui_'` 而非 `'Ui'`！）
    - `name.startsWith('GamePanels_')`
    - `name === 'ResManager'`
    - `name.startsWith('Stages_')`
    - `name.includes('_View_') || name.includes('_Views_')`
  - 特别核对：`src/chat/Provider.ts` 的参数名 `showFloatText` 不会被 `name === 'FloatText'` 误报；`UiBridges_AppUiBridge` 在核心/模型层中明确**允许**使用。
- **覆盖范围**：
  - 保留原有前缀：`src/networks/`、`src/notifications/`、`src/localData/`、`src/timer/`、`src/sounds/`（保留 `SOUNDS_LEGACY_UI_ALLOWLIST`）、`src/gameConfigs/`
  - 新增前缀：`src/appSessions/`、`src/auxiliaryTypes/`、`src/lang/`、`src/warSettings/`、`src/warOperations/`、`src/coSkills/`、`src/warRules/`、`src/warEvents/`
  - 新增精确文件：`src/helpers/GameFlow.ts`、`src/helpers/Compatibility.ts`、`src/graphics/Utils.ts`、`src/mapEditors/models/MeDrawer.ts`、`src/replayWar/Types.ts`
  - 全仓后缀匹配：所有 `*Gateway.ts`、`*Proxy.ts`、`*Model.ts`、`*Provider.ts`（注意：已核实 `src/baseWar/model/` 下没有任何 `*Model.ts` 文件，因此全仓 30 个非 view `*Model.ts` / `*Provider.ts` 均可直接覆盖；同时对 `src/users/Model.ts` 生效）。
- 保持非空覆盖断言（`matchedExact`、`matchedPrefixes`、`gatewayCount`、`proxyCount`、`modelCount`、`providerCount` 均需 `> 0`）。

#### 4.2 验收命令与人工冒烟清单
1. 类型检查：`npm run check`
2. 全量单测：`npm test`（含 `infra-egret-boundary.test.mjs`、`egret-modules.test.mjs`、`internal-modules.test.mjs`、`ui-bridges.test.mjs`、`app-scene-store.test.mjs`、`app-core-bootstrap.test.mjs`）
3. 生产构建：`npm run build`
4. 浏览器冒烟（`npm run dev`）：
   - 首屏 Loading → 登录 → 自动进入大厅（验证主资源先完 vs 登录先完两种时序）
   - `LobbyStartPanel` 切换所有子菜单（我的对局、单人列表、回放列表、观战列表、锦标赛等）
   - 进入并退出：多人战局、单人战局、回放、RLW 营地（连续切换 `RlwCampaignList` / `RlwCamp`）、地图编辑器（含触发 `MeDrawer` toast 提示）
   - 断线提示弹窗、重连自动登录、登出回到登录页、全局报错弹窗
   - 确认登录背景页 WebGL 提示文案与 `popstate` 返回提示行为与重构前一致

---

## 4. 关键注意事项与避坑指南

1. **`src/internal.ts` 导出顺序极其敏感**：eager 依赖必须排在消费方之前。每完成一个 Batch 的新增导出，务必立刻跑 `node --experimental-vm-modules --test tests/internal-modules.test.mjs` 和全量 `npm test`。
2. **`AppSceneStore.setScene` 必须同步派发且不可去重**：`LobbyStartPanel.ts` 的模式是先调用 `unloadAllWarsAndOpenCommonPanels()` 再立刻同步 `openPanel(...)`。如果 `SceneStore` 做了异步批处理或按 `scene.type` 去重，会导致 `closeAllPanelsExcept` 晚于新面板入队、把刚打开的页面关掉。
3. **`LegacyUiShell.install()` 时机**：必须早于 `AppCore.bootstrap()` 任何可能调用 `AppUiBridge.showToast/showError` 或 `gotoLogin()` 的时机。
4. **`LocalData_Storage.init()` 与 `StageScale` 时序**：`Stages_EgretHost.applyStageScale(LocalData_Storage.getStageScale())` 必须等待 `LocalData_Storage.init()` 完成后执行，且 `Lang_Utils.init()` 同样依赖 `LocalData_Storage.init()`。
5. **`CommonWarBasicSettingsPage` 的 `DataForSettingsRenderer`**：它原本继承 `Ui_Types_UiListItemData.UiListItemData`；抽离到 `WarSettings_PageDataTypes` 时只保留纯业务字段，在视图文件中用交叉类型 `& Ui_Types_UiListItemData.UiListItemData` 组合。
6. **`RlwCampaignList` / `RlwCamp` 自保留例外**：迁移到 `LegacyScenePanelSync` 时不要漏掉 `closeAllPanelsExcept` 中的自身例外，否则会造成闪烁关闭。
7. **AST 护栏勿误杀**：`Ui_` 前缀匹配确保放行 `UiBridges_`；标识符全等匹配 `FloatText` 确保放行 `showFloatText` 参数名。

---

## 5. 给新会话的直接开工指令

在新会话中可直接复制以下指令开始执行：

> 请阅读 `docs/architecture/pre-react-p0-plan.md` 和 `AGENTS.md`，严格按文档顺序分 Batch（Batch 1 → Batch 4）执行纯前端 P0 前置重构。每完成一个 Batch 后跑通 `npm run check` 和 `npm test`（Batch 3/4 追加 `npm run build`），确认无误并向我汇报后再继续下一个 Batch。不要触碰后端、协议、生成产物或任何未列出的无关文件，不要 stage 或 commit。
