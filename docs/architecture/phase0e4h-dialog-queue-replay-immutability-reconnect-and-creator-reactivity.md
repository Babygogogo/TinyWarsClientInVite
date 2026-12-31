# Phase 0E-4h：系统弹窗队列化与错误框回调修复、回放缓存不可变性、重连退避抖动与热数据同步、Creator 响应式订阅设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录在 `npm install react` 前落地 **Phase 0E-4h**（100% 单仓纯前端 `TinyWarsClientInVite`、**零** `TinyWarsGameServerCs` / **零** `TinyWarsExternals` / **零** `CommonProto.proto` / **零** `langTextGenerator` / **零** `.exml` / **零** `AllSkins.json` / **零** `default.res.json` / **零** 三份 Barrel `internal*.ts` 改动 / **零** `package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts`、`GamePanels_Manager.ts`、根 `README.md` 改动 / **零** Legacy 业务面板改动，仅含 `CommonErrorPanel.ts` 约 10 行的结算闩锁 bugfix）的全部精确设计与实施细节。
>
> **对齐状态**：2026-12-31 `/grill-me` 5 项核心决策已全部锁定为 **`1A / 2A / 3A / 4A / 5A`**（见 §1.2）；**Phase 1–4 已全部实施并通过验证**（`TinyWarsClientInVite` `refactor_for_ui_2`：`815ba45a` + `be48bb06` + `3fe96c0d` + `54623e41` + 本次 Phase 4 验收回写；`TinyWarsGameServerCs` `refactor_for_ui`：`be3931e1` 零改动；`TinyWarsExternals` `refactor_for_ui`：`4ec80997e` 零改动；详见 §8）。
>
> **前置基线**（三仓工作区均干净）：
> - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`2f341187`
> - `TinyWarsGameServerCs`（`refactor_for_ui`）：`be3931e1`
> - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`
>
> **后续关联路线**：完成本单 Phase 1–4 并通过全部门禁与真机 E2E 验收后，即可直接执行 `npm install react react-dom tailwindcss @tailwindcss/vite @vitejs/plugin-react` 启动 React-First 最小壳与首批垂直切片迁移；`ToastStore` 延后至该阶段在 `src/react/` 内随 React 壳一同建设。

---

## 1. 背景、实测缺口审计、已锁定决策与明确非目标（红线）

### 1.1 已核实代码缺口（4 项）

基于 `TinyWarsClientInVite`（`2f341187`）与 `TinyWarsGameServerCs`（`be3931e1`）当前源码实测，在执行 `npm install react` 前仍存在以下 4 项确定性前端缺口：

| # | 缺口 | 实测证据位置 | 影响 |
| :-: | :--- | :--- | :--- |
| 1 | **系统弹窗并发覆盖与 `CommonErrorPanel` 回调漏调** | [AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts#L502-L512) 直接将 `showAlert` / `showConfirm` / `showError` 透传至 `_handler`；[CommonErrorPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonErrorPanel.ts#L35-L64) 缺少 `_activeOpenData` + `_isHandled` 结算闩锁与 `_onClosed()` 覆写（对比 [CommonAlertPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonAlertPanel.ts#L30-L97) / [CommonConfirmPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonConfirmPanel.ts#L42-L128)）；[LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts#L15) 的 `showError` 未转发 `onClose` 回调 | 并发系统提示（如 `A1082`、`A1084`/`A1085`、`A1079`、`vite:preloadError` 与业务确认框）会直接覆盖当前可见弹窗，前一条提示在用户阅读前被静默关闭/替换；错误弹窗点击遮罩（`_setIsCloseOnTouchedMask`）、按 `Escape`（`_enableKeyEscapeToClosePanel`）或被新错误替换时漏调 `openData.callback`，且连续错误会覆盖最先触发的根因堆栈。 |
| 2 | **`RwModel.loadWar` 原地篡改缓存的 `SerialWar`** | [RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L294-L340) 的 `loadWar(warData, replayId)` 在 `normalMapId != null` 分支直接修改 `warData.setSeedRandomCurrentState(...)`、`field.setTileMap(...)`、`field.setUnitMap(...)`，在 `settingsForMfw != null` 分支直接覆写 `remainingVotesForDraw`、`drawVoteManager`、`weatherManager`、`warEventManager`、`playerManager`、`turnManager`、`field`、随机种子状态与 `taskObjectiveManager` | 调用方常直接传入来自 `ReplayDataResource` 内存缓存的 `SerialWar`；原地修改会污染缓存对象，导致再次进入同一回放或预览时出现初始状态/地图字段脏数据。 |
| 3 | **WS 重连固定退避无抖动与重连后同步缺口** | [Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L812-L832) 的 `_scheduleReconnect()` 使用固定指数退避 `Math.min(8000, 1000 * 2^n)`，无随机抖动（对比 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L773-L782) 的 `_computeHealthProbeDelayMs` 已采用 ±15% 抖动）；服务端 [GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L660-L672) 的 `_pushLoginBootstrapData` 在重连时已推送 `Mail`、`Broadcast`、`LobbyBadgeSummary` 及 `Mrr`/`Mmr` 设置，但**不推送** Chat 消息与已读进度；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L1147-L1214) 的 `_onMsgUserLogin()` 未在已同步或打开聊天时静默拉取增量 Chat，且 `_refreshActiveRouteHotResources(route)` 未覆盖 `RwReplayList`、`CampaignCreateCampaigns`、`CampaignCreateMaps`、`PreviewMapList`（`mode === "Atr"`） | 服务端重启后大量在线客户端会在完全相同的时刻点重连形成惊群效应；断线期间若产生新聊天消息或正停留在回放列表/战役列表/自动锦标赛预览页，重连后不会自动静默补齐最新状态。 |
| 4 | **`RoomCreatorBase` 与 `WarCreatorBase` 缺少 React 友好的实例级订阅能力** | [RoomCreatorBase.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerRooms/RoomCreatorBase.ts#L21-L130)、[WarCreatorBase.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/WarCreatorBase.ts#L14-L79) 及 5 个子类（[McrRoomCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/model/McrRoomCreator.ts)、[CcrRoomCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/coopCustomRoom/model/CcrRoomCreator.ts)、[MfrRoomCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiFreeRoom/model/MfrRoomCreator.ts)、[ScrWarCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singleCustomRoom/model/ScrWarCreator.ts)、[SrrWarCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singleRankRoom/model/SrrWarCreator.ts)）直接原地变更字段，仅部分方法派发全局 `Notifications_Dispatcher` 事件，漏掉了 `setWarName` / `setWarPassword` / `setWarComment` / `setBootTimerParams` / `tickTimerRegularTime` / `setSlotComment` / `setAiSkinId` 以及 MCR/CCR 的 `resetDataByTemplateWarRuleId` | 后续 React `CreateSettings` 表单无法通过 `useSyncExternalStore(creator.subscribe, () => creator.getRevision())` 稳定绑定当前 Creator 实例，也难以将复合重置（如切换规则模板）合并为单次渲染更新。 |

> [!NOTE]
> 代码核实勘误：此前排查曾怀疑 Legacy `CommonAlertPanel` / `CommonConfirmPanel` / `CommonInputPanel` 在被新弹窗替换时不会结算旧 Promise；实际读码确认 `CommonAlertPanel` 与 `CommonConfirmPanel` 均已有 `_activeOpenData` + `_isHandled` 闩锁，会在替换时调用 `prevOpenData.callbackOnClose?.()`。真正缺陷是：(a) 并发系统提示在用户阅读前被静默替换/丢弃；(b) `CommonErrorPanel` 缺少 `_activeOpenData` / `_isHandled` / `_onClosed()` 结算闩锁且连续错误会覆盖根因堆栈。

### 1.2 已锁定决策表（2026-12-31，`1A / 2A / 3A / 4A / 5A`）

| 决策项 | 锁定方案 | 核心语义 |
| :--- | :--- | :--- |
| **决策 1：`DialogQueue` 与 `ToastStore` 落位** | **方案 A** | 零 Barrel 改动（`internal.ts` / `internalBoard.ts` / `internalLegacy.ts` 严格不变）；在现有 [AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts) 内直接构建系统弹窗队列；`ToastStore` 延后至 `npm install react` 建设 React-First 壳时再引入。 |
| **决策 2：弹窗队列范围与 `showError` 处理** | **方案 A** | `Alert` + `Confirm` 共享**一条**统一 FIFO 队列（既防同类型覆盖，也防 Alert/Confirm 互盖；支持 `preserveOnLoginReset?: boolean` 与 `clearPendingDialogs`）；修复 [CommonErrorPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonErrorPanel.ts) 结算闩锁（约 10 行，零 `.exml`/`AllSkins.json` 改动），将 `AppUiBridgeHandler.showError` 扩展为 `(content: string, onClose?: () => void) => void`（可选第 2 参数，向后兼容），并为 `Error` 建设独立高优先级去重 FIFO 队列（pending 上限 **`5`** 条，保留最早根因堆栈）；16 个交互式 `input*` / `choose*` 弹窗保持直通（避免与 `isAutoClose: false`、`keepOpenOnConfirm: true`、`callbackForSettings` 产生死锁）。 |
| **决策 3：WS 重连抖动与重连后热数据同步** | **方案 A** | 在 [Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts) 的 `_scheduleReconnect()` 增加 ±15% 随机抖动（下限 `100ms`，对齐 `AppCore._computeHealthProbeDelayMs`）及 `setReconnectRandomForTest` 测试钩子；在 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts) 的 `_onMsgUserLogin()`（`!_tryFirstGoToLobby()` 分支）中，当 `Chat_Store.getSnapshot().hasSyncedMessages` 或 `UiBridges_AppUiBridge.isChatPanelOpen()` 为真时，静默触发增量 `Chat_Gateway.reqGetAllMessages(undefined, { silentErrorToast : true })` 与 `reqGetAllReadProgressList({ silentErrorToast : true })`；并扩展 `_refreshActiveRouteHotResources(route)` 覆盖 `RwReplayList`、`CampaignCreateCampaigns`、`CampaignCreateMaps`、`PreviewMapList`（`mode === "Atr"`）。 |
| **决策 4：`RoomCreatorBase` & `WarCreatorBase` 响应式订阅** | **方案 A** | 在 `RoomCreatorBase` 与 `WarCreatorBase` 新增实例级 `subscribe(listener: () => void): () => void`、`getRevision(): number`、`public notifyChanged(): void` 与 `protected _batchNotify<T>(fn: () => T): T`；为基类及全部 5 个子类（`McrRoomCreator`、`CcrRoomCreator`、`MfrRoomCreator`、`ScrWarCreator`、`SrrWarCreator`）的全部状态变更方法补齐通知（复合重置用 `_batchNotify` 合并为单次版本递增与通知）；保留既有全部 `Notifications_Dispatcher.dispatch(...)`；零 Legacy `*CreateSettingsPanel` / `*SettingsPage` 改动。 |
| **决策 5：验收标准与本次交付边界** | **方案 A（仅落盘文档）** | 本轮**仅**落盘本设计与实施文档，不修改任何 `.ts` / `.mjs` / `.cs` 文件；文档锁定完整 `phase0e4g` 级实施验收标准（Node VM 单测矩阵、AST 守卫、`eslint` diff 零新增错误、`npm run check`、`npm run testEgretCircleRef`、`npm test`、`npm run build`、以及经 `chrome-devtools-local` MCP 的真 Chrome `vite preview` + `vite dev` 联调本地 `Twgs.MainServer` E2E）。 |

### 1.3 明确非目标与红线

- **不实现 `ToastStore`**：延后至 `npm install react` 后在 React-First 壳内建设。
- **不将 16 个交互式 `input*` / `choose*` 弹窗纳入队列**：保留直通，防止与 `isAutoClose: false`、`keepOpenOnConfirm: true`、`callbackForSettings` 交互流程死锁。
- **不修改 Legacy `*CreateSettingsPanel` / `*SettingsPage` 业务面板**：除 `CommonErrorPanel.ts` 约 10 行结算闩锁 bugfix 外，不触碰任何其他 Legacy 面板或渲染器。
- **零** `TinyWarsGameServerCs`、`TinyWarsExternals`、`CommonProto.proto`、`CommonProto.dll`、`src/proto/schema/`、`langTextGenerator`、`src/lang/TextType.ts`、`src/lang/CommonText.{0,1,2}.json`、`.exml`、`AllSkins.json`、`default.res.json`、`package.json`、`tsconfig.json`、`eslint.config.ts`、`vite.config.ts`、`src/gamePanels/Manager.ts`、根 `README.md` 改动。
- **零**三份 Barrel 改动（`src/internal.ts`、`src/internalBoard.ts`、`src/internalLegacy.ts` 导出清单与顺序完全不变）。
- **严格保持仓库既有不变量**：
  - `AppSessions_DomainReadModelRegistry` 注册总数 = **`84` 项**；
  - `KnownPanelOpenDataMap` = **`134` 项**；
  - 客户端 Push 监听器 = **`23` 文件 / `97` 条唯一消息**；
  - `CommonBlockPanel` AST 白名单 = **`8` 文件**；
  - `Dict.ts` 活跃 `Scene` 面板 = **`40` 个**；
  - `LegacyUiShell.ts` 零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers` AST 引用。
- **不安装**任何新 npm 包，不新增 `src/react/**`；未经用户明确指令 **不执行** `git stage` / `git commit` / `git push`。

---

## 2. 受影响文件精确审计表、Tri-barrel/TDZ 核验与架构/时序图

### 2.1 受影响文件精确审计表（100% 单仓 `TinyWarsClientInVite`）

> 实际需修改的生产文件合计 **`12` 个**（Core `9` 个 + Entry `1` 个 + Legacy `2` 个）；[MfrRoomCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiFreeRoom/model/MfrRoomCreator.ts) 无子类独有 mutator（构造函数直接复用 `RoomCreatorBase` setter），仅纳入审计与单测覆盖，**无需修改源码**。

| 类别 | 状态 | 文件路径 | 主要职责变化 |
| :--- | :-: | :--- | :--- |
| Core | 修改 | [src/uiBridges/AppUiBridge.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/AppUiBridge.ts) | 统一 `Alert+Confirm` FIFO 队列、独立高优先级去重限流 `Error` FIFO 队列（pending 上限 5）、`preserveOnLoginReset`、`showError(content, onClose?)`、`clearPendingDialogs`、`getDialogQueueSnapshot` 及 `LegacyRuntime` 专用防死锁回放/兜底结算 helper |
| Core | 修改 | [src/uiBridges/LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts#L509-L511) | `lazyAppHandler.showAlert/showConfirm/showError` 改调 `AppUiBridge` 回放/兜底结算 helper，杜绝懒加载后重新入队死锁 |
| Core | 修改 | [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts) | `A1084`/`A1085`/`A1082`/`A1079` 系统确认框标 `preserveOnLoginReset: true`；`_resetToLogin()` / `resetForTest()` 调 `clearPendingDialogs`；`_onMsgUserLogin()` 增条件式静默 Chat 增量同步；`_refreshActiveRouteHotResources` 补 4 条路由 |
| Core | 修改 | [src/replayWar/model/RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L294-L340) | `loadWar` 入口执行 `const workingWarData = warData.clone()`，杜绝原地污染缓存 `SerialWar` |
| Core | 修改 | [src/networks/Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L21-L22), [L812-L832](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L812-L832) | `_scheduleReconnect()` 增加 ±15% 随机抖动（下限 `100ms`）与 `setReconnectRandomForTest` |
| Core | 修改 | [src/multiPlayerRooms/RoomCreatorBase.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerRooms/RoomCreatorBase.ts) | 新增 `subscribe` / `getRevision` / `notifyChanged` / `_batchNotify`，补齐全部 setter 与 timer mutator 通知（含相等短路） |
| Core | 修改 | [src/multiCustomRoom/model/McrRoomCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/model/McrRoomCreator.ts) | `resetDataByTemplateWarRuleId` 以 `_batchNotify` 包裹并调用 `notifyChanged()` |
| Core | 修改 | [src/coopCustomRoom/model/CcrRoomCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/coopCustomRoom/model/CcrRoomCreator.ts) | `resetDataByTemplateWarRuleId` 以 `_batchNotify` 包裹并通知；`setAiSkinId` 相等短路与通知；`deleteAiSkinId` 增 `index >= 0` 防护与通知 |
| Core | 仅审计/测 | [src/multiFreeRoom/model/MfrRoomCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiFreeRoom/model/MfrRoomCreator.ts) | 仅在构造函数委托调用基类 `setSelfPlayerIndex`/`setSelfCoId`/`setSelfUnitAndTileSkinId`，无需改动源码，直接纳入单测 |
| Core | 修改 | [src/auxiliaryTypes/WarCreatorBase.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/WarCreatorBase.ts) | 新增 `subscribe` / `getRevision` / `notifyChanged` / `_batchNotify`，补齐 `_setPlayerInfoList` / `setSaveSlotIndex` / `setSlotComment` 通知（含相等短路） |
| Core | 修改 | [src/singleCustomRoom/model/ScrWarCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singleCustomRoom/model/ScrWarCreator.ts) | `resetDataByTemplateWarRuleId` 与 `tickUnitAndTileSkinId` 以 `_batchNotify` 包裹；`tickUserId` 调 `notifyChanged()` |
| Core | 修改 | [src/singleRankRoom/model/SrrWarCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singleRankRoom/model/SrrWarCreator.ts) | `resetDataByTemplateWarRuleId` 以 `_batchNotify` 包裹；`tickUnitAndTileSkinId` 调 `notifyChanged()` |
| Entry | 修改 | [src/Main.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/Main.ts#L64-L72) | `_handleVitePreloadError` 的 `showConfirm` 增 `preserveOnLoginReset: true` |
| Legacy | 修改 | [src/common/view/CommonErrorPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonErrorPanel.ts#L25-L64) | 补 `_activeOpenData` + `_isHandled` 结算闩锁、`_doApplyOpenData()` 替换结算与 `_onClosed()` 覆写 |
| Legacy | 修改 | [src/uiBridges/LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts#L15) | `showError: (content, onClose) => GamePanels_Manager.openPanel(..., { content : content, callback : onClose })` |
| 测试 | 扩展/新增 | 见 §7.2 精确测试矩阵（扩展 6 份 + 新增 2 份） | 覆盖弹窗队列、懒加载回放、登录清理、重连抖动、重连同步、回放不可变性与 Creator 响应式 |

### 2.2 Tri-barrel 导出顺序与零 TDZ 核验

以下导出行号均已在基线 `2f341187` 仓内 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts) 实测确认：

- `L8`：`export * as UiBridges_AppUiBridge from "./uiBridges/AppUiBridge.ts";`（**保持仅导入 `AppSessions_BlockStore` + `type` 导入，零新增 runtime 依赖**，确保 [tests/ui-bridges.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ui-bridges.test.mjs) 的 `loadTranspiledModule(..., {})` 100% 兼容）
- `L14`：`export * as UiBridges_LegacyRuntime from "./uiBridges/LegacyRuntime.ts";`（已导入 `UiBridges_AppUiBridge`）
- `L25`：`export * as AppSessions_NavigationStore from "./appSessions/NavigationStore.ts";`
- `L26`：`export * as AppSessions_NetworkStore from "./appSessions/NetworkStore.ts";`
- `L94`：`export * as AutoTourneys_Mains_Provider from "./autoTourneys/mains/Provider.ts";`
- `L122`：`export * as AuxiliaryTypes_WarCreatorBase from "./auxiliaryTypes/WarCreatorBase.ts";`
- `L173`：`export * as Campaigns_Mains_Provider from "./campaigns/mains/Provider.ts";`
- `L183`：`export * as Chat_Store from "./chat/Store.ts";`
- `L184`：`export * as Chat_Provider from "./chat/Provider.ts";`
- `L185`：`export * as Chat_Gateway from "./chat/Gateway.ts";`
- `L257`：`export * as MultiPlayerRooms_RoomCreatorBase from "./multiPlayerRooms/RoomCreatorBase.ts";`
- `L258`：`export * as CoopCustomRoom_Model_CcrRoomCreator from "./coopCustomRoom/model/CcrRoomCreator.ts";`
- `L376`：`export * as AppSessions_AppCore from "./appSessions/AppCore.ts";`
- `L430`：`export * as MultiCustomRoom_Model_McrRoomCreator from "./multiCustomRoom/model/McrRoomCreator.ts";`
- `L435`：`export * as MultiFreeRoom_Model_MfrRoomCreator from "./multiFreeRoom/model/MfrRoomCreator.ts";`
- `L451`：`export * as Networks_Manager from "./networks/Manager.ts";`
- `L466`：`export * as ReplayWar_Model_RwModel from "./replayWar/model/RwModel.ts";`
- `L470`：`export * as SingleCustomRoom_Model_ScrWarCreator from "./singleCustomRoom/model/ScrWarCreator.ts";`
- `L480`：`export * as SingleRankRoom_Model_SrrWarCreator from "./singleRankRoom/model/SrrWarCreator.ts";`

**零 TDZ 证明**：
1. `AppSessions_AppCore`（`L376`）新增静态导入 `Chat_Store`（`L183`）、`Campaigns_Mains_Provider`（`L173`）、`AutoTourneys_Mains_Provider`（`L94`）均严格位于 `L376` 之前；`Chat_Gateway`（`L185`）与 `UiBridges_AppUiBridge`（`L8`）本就已导入；`ReplayWar_Model_RwModel`（`L466`）本就已导入且仅在函数体运行时调用，零顶层求值。
2. `Networks_Manager`、`RoomCreatorBase`、`WarCreatorBase` 及全部 5 个子类**零新增跨模块导入**。
3. 三份 Barrel 文件完全不动。

### 2.3 目标架构图与关键时序图

```mermaid
flowchart TD
    Caller["业务 / AppCore / Main / ActionPlanner"] --> PublicAPI["UiBridges_AppUiBridge 公开 API"]

    subgraph BridgeQueues["AppUiBridge 双轨系统弹窗队列（零 Barrel 改动）"]
        PublicAPI -->|"showAlert / showConfirm"| ModalCheck{"_hasCustomHandler?"}
        ModalCheck -->|"否（无头）"| ModalNoop["立即 no-op / *Async 返回默认值"]
        ModalCheck -->|"是"| ModalQ["统一 Alert+Confirm FIFO 队列"]
        ModalQ --> ActiveModal["_activeModal（唯一展示）"]

        PublicAPI -->|"showError(content, onClose?)"| ErrCheck{"_hasCustomHandler?"}
        ErrCheck -->|"否（无头）"| ErrNoop["立即 no-op"]
        ErrCheck -->|"是"| ErrDedup{"同 content 已活跃或排队?"}
        ErrDedup -->|"是"| ErrMerge["合并去重并挂载 extraOnCloseCallbacks"]
        ErrDedup -->|"否"| ErrCap{"pending >= 5?"}
        ErrCap -->|"是"| ErrDrop["丢弃新错误并安全调用 onClose"]
        ErrCap -->|"否"| ErrQ["独立高优先级 Error FIFO 队列"]
        ErrQ --> ActiveErr["_activeError（保留最早根因）"]
    end

    ActiveModal -->|"首次派发"| Handler["_handler（LegacyBase / LazyFallback / ReactPatch）"]
    ActiveErr -->|"首次派发"| Handler

    Handler -->|"LazyFallback 触发"| LoadLegacy["ensureLegacyLoaded()"]
    LoadLegacy -->|"加载成功 & token 已替换"| Replay["replayActiveModal / replayActiveError（跳过入队直接调当前 _handler）"]
    LoadLegacy -->|"加载失败或 token 未替换"| Fallback["settleActiveModalFallback / settleActiveErrorFallback（按 rawOptions 结算并推进队列）"]

    Handler -->|"LegacyUiBridgeAdapter"| Panels["CommonAlertPanel / CommonConfirmPanel / CommonErrorPanel（含 _onClosed 闩锁）"]
    Panels -->|"结算 callback / onClose"| Pump["先置 settled & 清 active -> try/finally 执行用户回调 -> _pumpQueue()"]
    Pump --> ModalQ
    Pump --> ErrQ
```

```mermaid
sequenceDiagram
    participant Net as Networks_Manager
    participant Core as AppSessions_AppCore
    participant Bridge as UiBridges_AppUiBridge
    participant Chat as Chat_Store / Chat_Gateway
    participant Route as ActiveRoute Hot Resources

    Note over Net,Core: 场景 A：嵌套 Confirm 与登录重置保留系统弹窗
    Bridge->>Bridge: Confirm1 活跃 + WarConfirm2 排队 + SysConfirm(A1079, preserveOnLoginReset=true) 排队
    Core->>Bridge: _resetToLogin() -> clearPendingDialogs({ preserveLoginReset: true })
    Bridge-->>Bridge: 丢弃 WarConfirm2（调 callbackOnClose ?? callbackOnCancel 结算 Promise），保留 SysConfirm(A1079)
    Note over Bridge: Confirm1 关闭回调内同步调 showAlert()（_modalCallbackDepth > 0）-> 入队 -> finally 泵出

    Note over Net,Route: 场景 B：WS 断线 ±15% 抖动重连与热数据补齐
    Net->>Net: _scheduleReconnect() 计算 Math.max(100, Math.round(base * (0.85 + safeRand * 0.3)))
    Net-->>Core: 重连登录成功 -> _onMsgUserLogin()（!_tryFirstGoToLobby()）
    alt hasSyncedMessages === true 或 isChatPanelOpen() === true
        Core->>Chat: void reqGetAllMessages(undefined, { silentErrorToast: true })
        Core->>Chat: void reqGetAllReadProgressList({ silentErrorToast: true })
    else 未同步且聊天面板未打开
        Core-->>Chat: 跳过静默拉取，避免冷启动额外带宽
    end
    Core->>Route: _refreshActiveRouteHotResources(route)（含 RwReplayList / CampaignCreate* / PreviewMapList Atr）
```

---

## 3. 改动 1：`AppUiBridge` 双轨系统弹窗队列、`CommonErrorPanel` 闩锁修复与 `LegacyRuntime` 防死锁回放

### 3.1 `src/uiBridges/AppUiBridge.ts` 类型与公开 API

1. **选项扩展（向后完全兼容）**：
   - 在 `AlertOptions` 与 `ConfirmOptions` 上各新增可选字段：
     ```ts
     preserveOnLoginReset? : boolean;
     ```
   - 将 `AppUiBridgeHandler.showError` 与导出函数 `showError` 扩展为：
     ```ts
     showError : (content: string, onClose?: () => void) => void;
     ```
     既有单参调用方与单参自定义 handler 仍 100% 编译/运行兼容。

2. **清理与诊断 API**：
   ```ts
   export interface ClearPendingDialogsOptions {
       readonly preserveLoginReset? : boolean; // 默认 true
       readonly clearActive?        : boolean; // 默认 false
       readonly settleDropped?      : boolean; // 默认 true
   }

   export type DialogQueueSnapshot = Readonly<{
       activeModalKind   : "alert" | "confirm" | null;
       pendingModalCount : number;
       hasActiveError    : boolean;
       pendingErrorCount : number;
   }>;

   export function clearPendingDialogs(options?: ClearPendingDialogsOptions): void;
   export function getDialogQueueSnapshot(): DialogQueueSnapshot;
   ```

3. **供 `LegacyRuntime.installLazyBridgeFallback()` 专用的防死锁回放/结算 Helper**（均零新增导入）：
   ```ts
   export function replayActiveModal(
       kind           : "alert" | "confirm",
       wrappedOptions : AlertOptions | ConfirmOptions,
   ): boolean;

   export function replayActiveError(wrappedOnClose?: () => void): boolean;

   export function settleActiveModalFallback(
       kind             : "alert" | "confirm",
       wrappedOptions   : AlertOptions | ConfirmOptions,
       onCallbackError? : (error: unknown) => void,
   ): void;

   export function settleActiveErrorFallback(
       wrappedOnClose?  : () => void,
       onCallbackError? : (error: unknown) => void,
   ): void;
   ```

### 3.2 统一 `Alert + Confirm` FIFO 队列规则

- **无头模式保护**：
  - 调用 `showAlert(options)` 时若 `!_hasCustomHandler("showAlert")`，立即返回（不入队）；
  - 调用 `showConfirm(options)` 时若 `!_hasCustomHandler("showConfirm")`，立即返回（不入队）；
  - `alertAsync` / `confirmAsync` / `confirmChoiceAsync` 在无头模式下维持立即 resolve 默认值。
- **内部状态**：
  - `_activeModal: QueuedModalEntry | null = null`
  - `_modalQueue: QueuedModalEntry[] = []`
  - `_modalCallbackDepth = 0`
- **每条 `QueuedModalEntry` 结构**：
  - `{ kind: "alert", rawOptions: AlertOptions, wrappedOptions: AlertOptions, settled: boolean }` 或 `{ kind: "confirm", rawOptions: ConfirmOptions, wrappedOptions: ConfirmOptions, settled: boolean }`。
- **单次结算与嵌套重入安全（例如 [ActionPlanner.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/actionPlanners/ActionPlanner.ts#L1377) 类确认回调链）**：
  - `wrappedOptions` 的 `callback` / `callbackOnCancel` / `callbackOnClose` 全部经同一 `settleAndRun(fn)` 包装：
    1. 若 `entry.settled` 已为 `true`，直接 `return`（严格保证至多结算一次）；
    2. 置 `entry.settled = true`，若 `_activeModal === entry` 则置 `_activeModal = null`；
    3. `++_modalCallbackDepth`；
    4. 在 `try { fn?.(); } finally { --_modalCallbackDepth; _pumpModalQueue(); }` 内执行用户原始回调。
  - 若用户回调内同步调用新的 `showAlert` / `showConfirm`：因 `_modalCallbackDepth > 0`，新条目进入 `_modalQueue`，待外层 `finally` 归零后由 `_pumpModalQueue()` 立即弹出；既保持严格 FIFO 顺序，又避免同步递归爆栈。
- **Handler 同步抛错防卡死**：
  - `_dispatchModalEntry(entry)` 在调用 `_handler.showAlert/showConfirm(entry.wrappedOptions)` 前将其设为 `_activeModal`；若 handler 同步抛错，在 `catch` 中置 `entry.settled = true`、清空 `_activeModal = null` 并继续向上抛出（`_pumpModalQueue()` 不吞异常），防止队列永久锁死。
- **Handler 生命周期**：
  - `setHandler(...)` / `resetHandler()`（全量重置，主要供单测隔离）：静默清空 `_activeModal`、`_modalQueue`、`_activeError`、`_errorQueue` 并重置深度计数器（不触发旧回调）。
  - `setBaseHandler(...)` / `clearBaseHandler()` / `patchHandler(...)`（运行时热切换/懒加载接管/React 切片挂载卸载）：**严格保留**当前活跃与排队的弹窗。
- **`clearPendingDialogs(options)` 语义**：
  - `preserveLoginReset = options?.preserveLoginReset ?? true`；
  - `clearActive = options?.clearActive ?? false`；
  - `settleDropped = options?.settleDropped ?? true`；
  - 从 `_modalQueue` 筛选保留 `preserveLoginReset && (entry.rawOptions.preserveOnLoginReset === true)` 的条目，其余放入 `dropped`；
  - 若 `clearActive === true` 且 `_activeModal != null` 且 `!(preserveLoginReset && (_activeModal.rawOptions.preserveOnLoginReset === true))`，将 `_activeModal` 一并移入 `dropped` 并置 `_activeModal = null`；
  - 对 `dropped` 中每条尚未结算条目置 `entry.settled = true`；若 `settleDropped === true`，在 `try/catch` 中结算：
    - `Confirm`：`entry.rawOptions.callbackOnClose ?? entry.rawOptions.callbackOnCancel`（**绝不**调用 `callback`！）；
    - `Alert`：`entry.rawOptions.callbackOnClose`；
  - 若 `clearActive === true`，同步清空 `_activeError` 与 `_errorQueue`（`settleDropped === true` 时同样安全调用各条 `rawOnClose` 与 `extraOnCloseCallbacks`）；
  - 最后若 `_activeModal == null && _modalCallbackDepth === 0`，调 `_pumpModalQueue()`（例如清除旧活跃框后立刻展示被保留下来的系统确认框）。

### 3.3 独立高优先级去重 `Error` FIFO 队列

- **常量**：`const MAX_PENDING_ERROR_QUEUE_SIZE = 5;`（最多 `1` 条活跃 + `5` 条待展示 = `6` 条不同错误）。
- **无头模式保护**：若 `!_hasCustomHandler("showError")`，立即返回（不入队）。
- **去重规则**：
  - 若 `_activeError?.content === content`，直接折叠；若本次调用带 `onClose`，追加至 `_activeError.extraOnCloseCallbacks`；
  - 否则在 `_errorQueue` 中按 `entry.content === content` 查找；命中则折叠并按需追加 `onClose` 至该条目的 `extraOnCloseCallbacks`。
- **限流保护**：
  - 若 `_activeError != null && _errorQueue.length >= MAX_PENDING_ERROR_QUEUE_SIZE`，丢弃新错误（保留先到达的根因堆栈），并安全调用 `onClose?.()`（防止死循环抛错刷爆弹窗队列）。
- **结算推进**：
  - `wrappedOnClose` 通过 `entry.settled` 保证幂等，先置 `entry.settled = true` 与 `_activeError = null`，再 `++_errorCallbackDepth`，在 `try { rawOnClose?.(); for (const cb of extraOnCloseCallbacks) cb(); } finally { --_errorCallbackDepth; _pumpErrorQueue(); }` 中完成回调并推进下一条。
  - 若 `_handler.showError` 同步抛错，在 `catch` 中置 `entry.settled = true`、清空 `_activeError = null` 后重抛，避免卡死。
  - 若 `extraOnCloseCallbacks` 中某回调抛错，逐个 `try/catch` 隔离确保其余回调与 `_pumpErrorQueue()` 正常执行。

### 3.4 `LegacyRuntime.installLazyBridgeFallback()` 防死锁回放契约

**为何不能直接再调公开 API**：在 [LegacyRuntime.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyRuntime.ts#L509-L511) 中，当业务首次触发 `UiBridges_AppUiBridge.showAlert/showConfirm/showError` 时，该条目**已经成为** `_activeModal` / `_activeError`；若 `_runLazyAppReplay` 异步加载完成后再次调用公开 `UiBridges_AppUiBridge.showConfirm(options)`，新调用会被当作第二条弹窗排在自身身后，造成永久死锁。

**精确接管流程**：
1. `lazyAppHandler.showAlert(wrappedOptions)`：
   ```ts
   showAlert : options => _runLazyAppReplay(
       state,
       "showAlert",
       () => {
           UiBridges_AppUiBridge.replayActiveModal("alert", options);
       },
       () => UiBridges_AppUiBridge.settleActiveModalFallback("alert", options, error => {
           Logger.warn("[LegacyRuntime] lazy bridge fallback callback threw in showAlert.", error);
       }),
   ),
   ```
2. `lazyAppHandler.showConfirm(wrappedOptions)`：同理调用 `replayActiveModal("confirm", options)` 与 `settleActiveModalFallback("confirm", options, ...)`。
3. `lazyAppHandler.showError(content, wrappedOnClose)`：调用 `replayActiveError(wrappedOnClose)` 与 `settleActiveErrorFallback(wrappedOnClose, ...)`。
4. **`AppUiBridge` 侧精确契约**：
   - `replayActiveModal(kind, wrappedOptions)`：校验 `_activeModal != null && !_activeModal.settled && _activeModal.kind === kind && _activeModal.wrappedOptions === wrappedOptions`。若条目在加载期间已被 `clearPendingDialogs` / `resetHandler` 取消或结算，直接返回 `false`（不重放过期弹窗）；否则若 `_hasCustomHandler(kind === "alert" ? "showAlert" : "showConfirm")`，跳过入队直接调用当前 `_handler.showAlert/showConfirm(wrappedOptions)`（自动兼容真实 Legacy base handler 与加载期间挂载的 React `patchHandler`！）并返回 `true`。
   - `settleActiveModalFallback(kind, wrappedOptions, onCallbackError?)`：校验当前 `_activeModal` 仍匹配且未结算；取出 **`entry.rawOptions`**（**严禁**使用 `wrappedOptions`！），按既有 `LegacyRuntime` 失败兜底语义选取：
     - `Alert`：`rawOptions.callbackOnClose ?? rawOptions.callback`
     - `Confirm`：`rawOptions.callbackOnClose ?? rawOptions.callbackOnCancel`（**绝不**调用 `callback`！）
     先置 `entry.settled = true` 与 `_activeModal = null`，在 `try/catch`（异常交给 `onCallbackError`）中执行该回调（处理同步抛错及 Promise rejection），最后在 `finally` 中调用 `_pumpModalQueue()` 推进排队项。
   - `replayActiveError(wrappedOnClose)` 与 `settleActiveErrorFallback(wrappedOnClose, onCallbackError?)`：对称校验 `_activeError?.wrappedOnClose === wrappedOnClose`；`replayActiveError` 直接调 `_handler.showError(entry.content, entry.wrappedOnClose)`；`settleActiveErrorFallback` 结算 `rawOnClose` + `extraOnCloseCallbacks` 并 `_pumpErrorQueue()`。

### 3.5 `CommonErrorPanel.ts` 与 `LegacyUiBridgeAdapter.ts` 修复

- [src/common/view/CommonErrorPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonErrorPanel.ts)（零 `.exml` / `AllSkins.json` 改动，完全对齐 `CommonAlertPanel.ts`）：
  - 新增私有字段：
    ```ts
    private _activeOpenData : OpenData | null = null;
    private _isHandled      = false;
    ```
  - `_doApplyOpenData()` 顶部：保存 `prevOpenData` / `prevHandled`，更新 `_activeOpenData = openData` 与 `_isHandled = false`；若 `prevOpenData != null && !prevHandled`，调用 `prevOpenData.callback?.()`。
  - 新增覆写：
    ```ts
    protected override async _onClosed(): Promise<void> {
        const prevOpenData   = this._activeOpenData;
        const prevHandled    = this._isHandled;
        this._activeOpenData = null;
        this._isHandled      = true;

        await super._onClosed();

        if ((prevOpenData != null) && (!prevHandled)) {
            prevOpenData.callback?.();
        }
    }
    ```
  - `_onTouchedBtnClose()`：若 `openData == null || this._isHandled` 直接返回；否则先置 `this._isHandled = true`，调用 `this.closePanel()` 再执行 `openData.callback?.()`。
  - 覆盖全部关闭路径：关闭按钮、遮罩点击、键盘 `Escape`、程序化 `closePanel()` 与 `openData` 替换。
- [src/uiBridges/LegacyUiBridgeAdapter.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyUiBridgeAdapter.ts#L15)：
  ```ts
  showError : (content, onClose) => GamePanels_Manager.openPanel(
      GamePanels_Dict.getDict().CommonErrorPanel,
      { content : content, callback : onClose },
  ),
  ```

### 3.6 4 处系统弹窗标记 `preserveOnLoginReset: true` 与登录/测试清理

| 位置 | 提示类型 | 改动 |
| :--- | :--- | :--- |
| [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L657-L684) `_showClientUpdateConfirm` | `A1084` / `A1085` 客户端版本/协议更新提示 | `showConfirm({ ..., preserveOnLoginReset : true })` |
| [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L730-L742) `_handleIdbHealthSnapshot` | `A1082` IndexedDB 版本冲突刷新提示 | `showConfirm({ ..., preserveOnLoginReset : true })` |
| [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L1135-L1145) `_onMsgCommonServerDisconnect` | `A1079` 服务端维护断开提示 | `showConfirm({ ..., preserveOnLoginReset : true })` |
| [Main.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/Main.ts#L64-L72) `_handleVitePreloadError` | 运行期动态分包更新提示 | `showConfirm({ ..., preserveOnLoginReset : true })` |

- [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L1254-L1265) `_resetToLogin()`：在 `Helpers_GameFlow.gotoLogin()` 前调用：
  ```ts
  UiBridges_AppUiBridge.clearPendingDialogs?.({ preserveLoginReset : true });
  ```
- [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L526-L628) `resetForTest()`：追加：
  ```ts
  UiBridges_AppUiBridge.clearPendingDialogs?.({
      preserveLoginReset : false,
      clearActive        : true,
      settleDropped      : false,
  });
  ```
  （确保连续测试如 `window.onerror` 用例间不会因上一条错误弹窗仍处于 active 状态而阻塞或串扰）。

---

## 4. 改动 2：`RwModel.loadWar` 缓存不可变性修复

- 目标文件：[src/replayWar/model/RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L294-L340)
- **修改方案**：在 `loadWar(warData, replayId)` 入口（卸载旧 `_war` 之后）立即克隆：
  ```ts
  const workingWarData = warData.clone();
  ```
  并将函数体内**所有**对 `warData` 的读取与写入全部替换为 `workingWarData`：
  1. `Helpers_ProtoSchema_WarSerialization_SerialWar.getNormalMapId(workingWarData)`
  2. `normalMapId != null` 分支中的 `workingWarData.getField()`、`workingWarData.setSeedRandomCurrentState(...)`、`workingWarData.getSeedRandomInitialState()?.clone()`
  3. `workingWarData.getSettingsForMfw()` 分支中的全部 10 项 `workingWarData.set*(...)`
  4. `war.init(workingWarData, await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(workingWarData.getSettingsForCommon()?.getConfigVersion())))`
- **收益**：`ReplayDataResource` 内存缓存中的原始 `SerialWar` 永远保持只读不变，彻底消除重复进入同一回放或交叉打开地图预览时的隐性脏状态。

---

## 5. 改动 3：WS 重连 ±15% 退避抖动与重连后热数据同步扩展

### 5.1 `src/networks/Manager.ts` 随机抖动

- 新增常量与测试钩子（紧邻 [Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L21-L22)）：
  ```ts
  const RECONNECT_INITIAL_DELAY_MS  = 1000;
  const RECONNECT_MAX_DELAY_MS      = 8000;
  const RECONNECT_MIN_DELAY_MS      = 100;
  const RECONNECT_JITTER_FACTOR     = 0.15;

  let _reconnectRandomForTest: (() => number) | null = null;

  export function setReconnectRandomForTest(randomFn: (() => number) | null): void {
      _reconnectRandomForTest = randomFn;
  }

  function _computeReconnectDelayMs(attemptCount: number): number {
      const baseMs    = Math.min(RECONNECT_MAX_DELAY_MS, RECONNECT_INITIAL_DELAY_MS * (2 ** attemptCount));
      const rawRandom = _reconnectRandomForTest != null ? _reconnectRandomForTest() : Math.random();
      const safeRand  = Number.isFinite(rawRandom)
          ? Math.min(1, Math.max(0, rawRandom))
          : 0.5;
      const jitter    = (1 - RECONNECT_JITTER_FACTOR) + safeRand * (RECONNECT_JITTER_FACTOR * 2);
      return Math.max(RECONNECT_MIN_DELAY_MS, Math.round(baseMs * jitter));
  }
  ```
- 修改 `_scheduleReconnect()`（[Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/networks/Manager.ts#L818)）：
  ```ts
  const delayMs = _computeReconnectDelayMs(_reconnectAttemptCount);
  ```
- 与 `AppCore._computeHealthProbeDelayMs` 完全一致：`safeRand = 0` → `0.85x`、`0.5` → `1.0x`、`1` → `1.15x`、非有限值（`NaN` / `±Infinity`）→ `1.0x`，下限 `100ms`。

### 5.2 `src/appSessions/AppCore.ts` 条件式静默 Chat 同步与活跃路由热刷新扩展

> 服务端现状确认：[GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L660-L672) 的 `_pushLoginBootstrapData` 已在重连登录时推送 `Mail`、`Broadcast`、`LobbyBadgeSummary` 及 `Mrr`/`Mmr` 设置，但**不推送** `Chat` 消息与已读进度。

1. 新增 `_syncChatOnReconnect()` 并在 `_onMsgUserLogin()` 的 `!_tryFirstGoToLobby()` 分支（[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L1149-L1157)）调用：
   ```ts
   function _syncChatOnReconnect(): void {
       const hasSyncedMessages = Chat_Store.getSnapshot?.()?.hasSyncedMessages === true;
       const isChatOpen        = UiBridges_AppUiBridge.isChatPanelOpen?.() === true;
       if ((!hasSyncedMessages) && (!isChatOpen)) {
           return;
       }
       void Chat_Gateway.reqGetAllMessages?.(undefined, { silentErrorToast : true });
       void Chat_Gateway.reqGetAllReadProgressList?.({ silentErrorToast : true });
   }
   ```
   - `Chat_Gateway.reqGetAllMessages` 内部已根据 `snap.hasSyncedMessages && snap.syncedUserId === selfUserId` 自动走增量拉取与并发去重；传入 `{ silentErrorToast : true }` 避免后台静默补齐失败打扰玩家。

2. 扩展 `_refreshActiveRouteHotResources(route)`（[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L1160-L1214)），新增以下 4 个分支：
   ```ts
   case "RwReplayList":
       void ReplayWar_Model_RwModel.ReplayIdSetResource.load(null, true);
       break;
   case "CampaignCreateCampaigns":
       void Campaigns_Mains_Provider.EnabledCampaignIdArrayResource.load(null, true);
       break;
   case "CampaignCreateMaps":
       void Campaigns_Mains_Provider.CampaignInfoResource.load(route.campaignId, true);
       void Campaigns_Mains_Provider.CampaignMapTimestampDictResource.load(route.campaignId, true);
       break;
   case "PreviewMapList":
       if (route.mode === "Atr") {
           void AutoTourneys_Mains_Provider.TourneyInfoResource.load(route.tourneyId, true);
           void AutoTourneys_Mains_Provider.FullMapInfoResource.load(route.tourneyId, true);
       }
       break;
   ```
   （已核实全部导出常量名：`ReplayIdSetResource` 见 [RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L128)；`EnabledCampaignIdArrayResource` / `CampaignInfoResource` / `CampaignMapTimestampDictResource` 见 [campaigns/mains/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/campaigns/mains/Provider.ts#L174-L178)；`TourneyInfoResource` / `FullMapInfoResource` 见 [autoTourneys/mains/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/Provider.ts#L117-L118)。）

---

## 6. 改动 4：`RoomCreatorBase` & `WarCreatorBase` 实例级响应式订阅

### 6.1 统一订阅契约（两份基类完全一致）

在 [RoomCreatorBase.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerRooms/RoomCreatorBase.ts) 与 [WarCreatorBase.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/WarCreatorBase.ts) 中各新增以下成员（零新依赖，直接支持 React `useSyncExternalStore(creator.subscribe, () => creator.getRevision())`）：

```ts
private readonly _listeners = new Set<() => void>();
private _revision           = 0;
private _batchDepth         = 0;
private _batchDirty         = false;

public subscribe(listener: () => void): () => void {
    this._listeners.add(listener);
    let unsubscribed = false;
    return () => {
        if (unsubscribed) {
            return;
        }
        unsubscribed = true;
        this._listeners.delete(listener);
    };
}

public getRevision(): number {
    return this._revision;
}

public notifyChanged(): void {
    if (this._batchDepth > 0) {
        this._batchDirty = true;
        return;
    }
    ++this._revision;
    if (this._listeners.size === 0) {
        return;
    }
    for (const listener of [...this._listeners]) {
        if (this._listeners.has(listener)) {
            listener();
        }
    }
}

protected _batchNotify<T>(fn: () => T): T {
    ++this._batchDepth;
    try {
        return fn();
    } finally {
        --this._batchDepth;
        if ((this._batchDepth === 0) && (this._batchDirty)) {
            this._batchDirty = false;
            this.notifyChanged();
        }
    }
}
```

- `public notifyChanged()` 供后续 React 子编辑器直接修改 `getSettingsForCommon()` / `getInstanceWarRule()` 等 protobuf 子对象后显式触发刷新。
- 遍历快照 `[...this._listeners]` 并校验 `this._listeners.has(listener)`，确保监听回调中动态退订不会漏调或误调已退订回调。

### 6.2 全部 7 份 Creator 文件 Mutator 接线明细

| 文件 | 方法 | 接线要求 |
| :--- | :--- | :--- |
| [RoomCreatorBase.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerRooms/RoomCreatorBase.ts) | `setSelfPlayerIndex` / `setSelfCoId` / `setSelfUnitAndTileSkinId` | 保留现有值变更判断与 `Notifications_Dispatcher.dispatch(...)`，追加 `this.notifyChanged()` |
| | `setWarName` / `setWarPassword` / `setWarComment` | 新增 `if (this._xxx !== value)` 相等短路，变更时赋值并调 `this.notifyChanged()` |
| | `setBootTimerParams` | 按长度与元素逐项比较，无变化时早退；变化时 `splice` 并调 `this.notifyChanged()` |
| | `tickBootTimerType` | 委托 `setBootTimerParams(...)`，自动单次通知 |
| | `tickTimerRegularTime` | 修改 `params[1]` 后若值发生变化则调 `this.notifyChanged()`（委托 `tickBootTimerType()` 分支自动通知） |
| [McrRoomCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/model/McrRoomCreator.ts) | `resetDataByTemplateWarRuleId` | 整个方法体以 `this._batchNotify(() => { ...; this.notifyChanged(); })` 包裹，确保内部调用 `setSelfCoId` 合并为单次 `revision` 递增与单次通知 |
| [CcrRoomCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/coopCustomRoom/model/CcrRoomCreator.ts) | `resetDataByTemplateWarRuleId` | 整个方法体以 `this._batchNotify(() => { ...; this.notifyChanged(); })` 包裹，合并 `setSelfPlayerIndex` / `setSelfUnitAndTileSkinId` / `resetAiSkinInfoArray` / `setSelfCoId` |
| | `setAiSkinId` | 若已存在且 `info.getUnitAndTileSkinId() === skinId` 则早退；否则更新/追加并调 `this.notifyChanged()` |
| | `deleteAiSkinId` | 增加 `const index = infoArray.findIndex(...); if (index < 0) { return; }`（修复原先缺失时误删末尾元素的隐患），`splice` 后保留 `Notifications_Dispatcher.dispatch("CcrCreateAiCoIdChanged")` 并调 `this.notifyChanged()` |
| [MfrRoomCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiFreeRoom/model/MfrRoomCreator.ts) | （无子类 mutator） | 构造函数直接委托基类 setter；仅需单测验证继承行为 |
| [WarCreatorBase.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/WarCreatorBase.ts) | `_setPlayerInfoList` | `splice` 后调 `this.notifyChanged()` |
| | `setSaveSlotIndex` | 保留变更判断与 `Notifications_Dispatcher.dispatch("WarCreator_SaveSlotIndexChanged")`，追加 `this.notifyChanged()` |
| | `setSlotComment` | 新增 `if (this._saveSlotComment !== comment)` 相等短路，变更时赋值并调 `this.notifyChanged()` |
| [ScrWarCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singleCustomRoom/model/ScrWarCreator.ts) | `resetDataByTemplateWarRuleId` | 整个方法体以 `this._batchNotify(() => { ...; this.notifyChanged(); })` 包裹（保留 `WarCreator_TemplateWarRuleIdChanged` 派发） |
| | `tickUserId` | 修改后保留 `WarCreator_PlayerInfoChanged` 派发并调 `this.notifyChanged()` |
| | `tickUnitAndTileSkinId` | 整个方法体以 `this._batchNotify(() => { ...; this.notifyChanged(); })` 包裹，交换两名玩家皮肤时仍派发原有 1~2 条 `WarCreator_PlayerInfoChanged`，但实例订阅者仅触发 1 次 |
| [SrrWarCreator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singleRankRoom/model/SrrWarCreator.ts) | `resetDataByTemplateWarRuleId` | 整个方法体以 `this._batchNotify(() => { ...; this.notifyChanged(); })` 包裹（保留 `WarCreator_TemplateWarRuleIdChanged` 派发） |
| | `tickUnitAndTileSkinId` | 修改后保留 `WarCreator_PlayerInfoChanged` 派发并调 `this.notifyChanged()` |

> 所有现有 `Notifications_Dispatcher.dispatch(...)` 派发次数与 payload 保持 100% 不变；Legacy `*CreateSettingsPanel` / `*SettingsPage` 零改动。

---

## 7. 分阶段施工计划、测试矩阵、关键陷阱清单与真实 Chrome E2E 验收方案

### 7.1 4 个 Phase 实施清单

- **Phase 1（双轨系统弹窗队列 + 错误框闩锁 + 回放不可变性）**：
  1. 复核三仓 `git status --short` 确认工作区干净。
  2. 修改 `AppUiBridge.ts`、`LegacyRuntime.ts`、`CommonErrorPanel.ts`、`LegacyUiBridgeAdapter.ts`、`Main.ts` 及 `AppCore.ts`（4 处 `preserveOnLoginReset: true` + `_resetToLogin()` / `resetForTest()` 清理调用）。
  3. 修改 `RwModel.ts` 的 `loadWar` 入口克隆。
- **Phase 2（WS 重连抖动 + 重连热数据同步 + Creator 响应式订阅）**：
  1. 修改 `Networks_Manager`（±15% 抖动与测试钩子）。
  2. 修改 `AppCore.ts`（`_syncChatOnReconnect()` 与 `_refreshActiveRouteHotResources` 4 个新路由分支）。
  3. 修改 `RoomCreatorBase.ts`、`McrRoomCreator.ts`、`CcrRoomCreator.ts`、`WarCreatorBase.ts`、`ScrWarCreator.ts`、`SrrWarCreator.ts`。
- **Phase 3（单测矩阵与静态门禁）**：
  1. 按 §7.2 扩展 6 份既有测试并新增 2 份测试（同时适配既有手写 mock 与固定退避断言）。
  2. 执行 `npx eslint`（变动文件 diff 零新增报错）、`npm run check`、`npm run testEgretCircleRef`。
- **Phase 4（全量门禁、构建、真机 E2E 与验收回写）**：
  1. 执行全量 `npm test` 与 `npm run build`。
  2. 启动本地 `Twgs.MainServer`（或复用现有会话），经 `chrome-devtools-local` MCP 在 `vite preview` 与 `vite dev` 下执行 §7.4 4 个 E2E 场景。
  3. 将实测结果回写 §8 验收清单，并复核三仓 `git status --short`。

### 7.2 精确测试矩阵

| 性质 | 测试文件 | 核心断言内容 |
| :-: | :--- | :--- |
| 扩展 | [tests/ui-bridges.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ui-bridges.test.mjs) | 统一 `Alert+Confirm` FIFO（防互盖）、嵌套回调内重入 `showAlert`/`showConfirm` 严格顺序、handler/callback 同步抛错不卡死队列、`setBaseHandler`/`patchHandler` 保留队列而 `setHandler`/`resetHandler` 清空队列、`clearPendingDialogs` 保留 `preserveOnLoginReset: true` 并用 `callbackOnClose ?? callbackOnCancel` 结算被丢弃 `*Async` Promise（绝不调用 `callback`）、`Error` 去重并挂载 `extraOnCloseCallbacks`、pending 上限 **`5`** 丢弃并调用 `onClose`、`CommonErrorPanel` 关闭按钮/遮罩/`Escape`/替换单次结算闩锁、`LegacyUiBridgeAdapter.showError` 转发 `onClose` |
| 扩展 | [tests/legacy-runtime.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs) | 更新 [L1904](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs#L1904) 的 `showError` mock 调用 `onClose`；验证懒加载接管后活跃 `Alert`/`Confirm`/`Error` 无死锁重放、加载中 `patchHandler` 生效、加载中 `clearPendingDialogs` 取消过期重放、chunk 失败时严格按 `rawOptions` 兜底结算并推进后续排队项 |
| 扩展 | [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs)<br>[tests/session-logout-and-disconnect-recovery.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/session-logout-and-disconnect-recovery.test.mjs) | 按需补齐 mock stub；验证 `A1082`、`A1084`、`A1085`、`A1079` 均携带 `preserveOnLoginReset: true`；`_resetToLogin()` 丢弃排队战局确认框同时保留系统确认框；`resetForTest()` 彻底清理 active 与 pending 弹窗 |
| 扩展 | [tests/network-lang-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/network-lang-store.test.mjs) | 在既有精确延迟断言（[L413](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/network-lang-store.test.mjs#L413)、[L451](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/network-lang-store.test.mjs#L451)、[L587](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/network-lang-store.test.mjs#L587)）通过 `setReconnectRandomForTest(() => 0.5)` 固定基线（`finally` 还原）；新增抖动边界测试：`0` → `0.85x`、`1` → `1.15x`、`NaN`/`±Infinity` → `1.0x`、最小夹紧 `100ms` |
| 扩展 | [tests/reconnect-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/reconnect-sync.test.mjs) | 补齐手写 `internal` mock（`Chat_Store`、`Chat_Gateway.reqGetAllMessages`/`reqGetAllReadProgressList`、`Campaigns_Mains_Provider`、`AutoTourneys_Mains_Provider`、`ReplayWar_Model_RwModel.ReplayIdSetResource`、`UiBridges_AppUiBridge.isChatPanelOpen`）；验证未同步且关闭聊天时跳过静默拉取、`hasSyncedMessages` 或 `isChatPanelOpen` 时以 `{ silentErrorToast : true }` 拉取消息与已读进度；覆盖 `RwReplayList`、`CampaignCreateCampaigns`、`CampaignCreateMaps`、`PreviewMapList`（`Atr` vs `Mrr`/`Mmr`） |
| 新增 | `tests/rw-model-immutability.test.mjs` | 验证 `RwModel.loadWar` 在 `normalMapId != null` 与 `settingsForMfw != null` 两个分支均不修改调用方传入的 `SerialWar`（含嵌套 `field`、`tileMap`、`unitMap` 与随机状态） |
| 新增 | `tests/creator-reactivity.test.mjs` | 覆盖 `RoomCreatorBase`、`McrRoomCreator`、`CcrRoomCreator`、`MfrRoomCreator`、`WarCreatorBase`、`ScrWarCreator`、`SrrWarCreator`：单调 `getRevision()`、`subscribe`/幂等退订、回调内退订安全、相等 setter 不递增、`notifyChanged()` 外部触发、`resetDataByTemplateWarRuleId` 与 `ScrWarCreator.tickUnitAndTileSkinId` 的 `_batchNotify` 单次合并、`CcrRoomCreator.deleteAiSkinId` 缺省不误删、全部原有 `Notifications_Dispatcher` 事件保留 |
| 零回归复跑 | `tests/internal-modules.test.mjs`、`tests/constant-map-inlining.test.mjs`、`tests/infra-egret-boundary.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`、`tests/ws-rpc-manager.test.mjs`、`tests/panel-open-data-map.test.mjs`、`tests/scene-navigation-boundary.test.mjs` | 确认 `84` ReadResource、`97` Push、`134` PanelOpenDataMap、`8` CommonBlockPanel 白名单、`40` 活跃 `Scene` 面板与 `LegacyUiShell` AST 边界不变 |

### 7.3 关键陷阱清单（审计已核实）

1. **`LegacyRuntime` 懒加载防死锁与原始回调语义**：异步加载完成后**禁止**再调公开 `showAlert`/`showConfirm`/`showError`；失败兜底必须读取 `entry.rawOptions`（`Alert` 取 `callbackOnClose ?? callback`，`Confirm` 取 `callbackOnClose ?? callbackOnCancel`，绝不调 `callback`）。
2. **`AppUiBridge.ts` 零新增 `../internal.ts` 导入**：保持 [tests/ui-bridges.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ui-bridges.test.mjs) 的 `loadTranspiledModule('uiBridges/AppUiBridge', {})` 直接可用。
3. **`setBaseHandler`/`patchHandler` 与 `setHandler`/`resetHandler` 语义区分**：前者保留弹窗队列（供懒加载接管与 React 切片挂载），后者清空队列（供测试隔离）。
4. **`tests/network-lang-store.test.mjs` 精确延迟断言**：[L413](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/network-lang-store.test.mjs#L413)、[L451](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/network-lang-store.test.mjs#L451)、[L587](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/network-lang-store.test.mjs#L587) 原本断言无抖动精确值 `1000`/`2000`/`4000`/`8000`，须注入 `setReconnectRandomForTest(() => 0.5)` 并在 `finally` 重置为 `null`。
5. **`tests/legacy-runtime.test.mjs` [L1904](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/legacy-runtime.test.mjs#L1904) 的 `showError` mock**：因新增 Error 队列一次仅展示 1 条，mock 须调用 `onClose?.()`（或在断言 `"after-uninstall"` 前关闭首条错误），否则第二条 `"after-uninstall"` 会留在 pending 队列而不会立刻出现在 `baseCalls.at(-1)`。
6. **手写 `internal` mock 补桩**：`tests/reconnect-sync.test.mjs`、`tests/app-core-bootstrap.test.mjs`、`tests/session-logout-and-disconnect-recovery.test.mjs` 需按需补齐 `Chat_Store`、`Campaigns_Mains_Provider`、`AutoTourneys_Mains_Provider` 及 `UiBridges_AppUiBridge.clearPendingDialogs` / `isChatPanelOpen`。
7. **`AppCore.resetForTest()` 必须清理活跃与排队弹窗**：否则 [app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs#L2908-L2953) 中连续 `window.onerror` 测试会出现上一轮错误弹窗跨用例残留。
8. **`RwModel.loadWar` 无遗漏替换**：必须把函数体内每一处 `warData` 引用全部改为 `workingWarData`，确保无任何残余原地写操作。

### 7.4 真实 Chrome（`chrome-devtools-local` MCP）E2E 验收场景

> 遵循本机浏览器调试规则：通过 `chrome-devtools-local` MCP（连接 `http://127.0.0.1:9222`）执行 E2E；若本地调试 Chrome 未启动或 MCP 未加载，直接告知用户，**不得**静默回退到内置 `browser` 子代理。

在 `vite preview`（生产构建）与 `vite dev`（联调本地 `Twgs.MainServer`）下依次验证：

1. **系统弹窗双轨队列与 `CommonErrorPanel` 回调推进**：触发连续 `Alert` + `Confirm` 及重复/不同 `Error`；确认严格 FIFO 逐条展示无互盖、重复 `Error` 折叠去重、通过点击遮罩及按 `Escape` 关闭 `CommonErrorPanel` 均能正常推进下一条排队错误且无控制台异常。
2. **回放缓存不可变性**：加载一份回放 → 退出回放 → 再次进入同一回放并打开地图预览；确认瓦片、单位、回合与随机状态完全一致，无脏数据。
3. **WS 重连抖动与热数据补齐**：在已打开/同步过聊天的会话中停启或断开重连本地 `Twgs.MainServer`，验证退避延迟落于 `[0.85x, 1.15x]`（`>= 100ms`）、重连后自动静默拉取增量聊天与已读进度，并在停留 `RwReplayList` / `CampaignCreateCampaigns` 时自动触发热数据刷新。
4. **Creator 流程零回归**：依次进入 MCR、CCR、SCR、SRR 的 `CreateSettings` 页面切换规则模板、CO、皮肤、计时器与房间备注，验证 Legacy 界面交互零异常、无控制台报错。

---

## 8. Phase 4 验收结果记录（2026-12-31）

- [x] 三仓 `git status --short` 核验：`TinyWarsClientInVite` 仅含本单授权文件；`TinyWarsGameServerCs` 与 `TinyWarsExternals` 零改动。
- [x] `npx eslint`（变动 15 个 `src/` 文件）：0 新增 error（13 个文件 `0` error / `0` warning；2 个文件仅含基线既有 error）。
- [x] `npm run check`（`tsc --noEmit`）：通过（exit `0`）。
- [x] `npm run testEgretCircleRef`：通过（`7 / 7`）。
- [x] 定向测试矩阵（§7.2 全部扩展 + 新增 + 既有不变量回归，共 19 个文件）：通过（`259 / 259`）。
- [x] 全量 `npm test`：通过（`1179 / 1179`）。
- [x] `npm run build`：通过（`3237` modules，`7.78s`，零 sourcemap 警告）且 `dist/` 与 4 份 V3 hidden `.js.map` 核验通过。
- [x] 既有不变量复核：`DomainReadModelRegistry = 84`、`KnownPanelOpenDataMap = 134`、Push = `23` 个调用文件（`24` 含 `Manager.ts` 定义）/ `97` 条唯一消息、`CommonBlockPanel` 白名单 = `8`、`Dict.ts` 活跃 `Scene` 面板 = `40`、`LegacyUiShell.ts` AST 边界不变（零 `Stages_BoardRuntime` / 零 `Ui_Utils_UiSizerHelpers`）。
- [x] `chrome-devtools-local` MCP 真机 E2E（§7.4 场景 1–4，`vite preview` + `vite dev` 联调本地 `Twgs.MainServer`）：通过。

### 实测明细

- **三仓提交基线与授权文件核验（零 `TinyWarsGameServerCs` / `TinyWarsExternals` / 红线路径改动）**：
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：`815ba45a`（设计文档）、`be48bb06`（Phase 1）、`3fe96c0d`（Phase 2）、`54623e41`（Phase 3）及本次 Phase 4 验收回写。
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`be3931e1`（零改动，工作区干净）。
  - `TinyWarsExternals`（`refactor_for_ui`）：`4ec80997e`（零改动，工作区干净）。
  - `2f341187..54623e41` 精确变动：`15` 个 `src/` 文件（含 `src/uiBridges/PanelOpenDataMap.ts`，将 `CommonAlertPanel` / `CommonConfirmPanel` 的 OpenData 类型收窄为 `Omit<..., "preserveOnLoginReset">` 并保持 `KnownPanelOpenDataMap = 134`）、`13` 个 `tests/` 文件、`1` 个设计文档。
  - 红线路径 `git diff --stat 2f341187..HEAD -- src/internal.ts src/internalBoard.ts src/internalLegacy.ts src/gamePanels/Manager.ts package.json tsconfig.json eslint.config.ts vite.config.ts README.md index.html src/proto/schema src/lang src/assets/resource src/react` 完全为空。
- **静态检查与自动化测试门禁（`TinyWarsClientInVite`）**：
  - ESLint（15 个变动 `src/` 文件对比基线 `2f341187`）：**0 新增 error**。其中 13 个文件 `E:0 W:0`；`src/common/view/CommonErrorPanel.ts` 为 `E:2 W:0`（较基线 `E:3 W:0` 减少 1 个 L60 `no-unused-expressions`，仅余基线既有 L5 `Lang_Constants` 未使用与 L16 `any`）；`src/replayWar/model/RwModel.ts` 为 `E:1 W:0`（同基线既有 L147 `key-spacing`）。
  - `npm run check`（`tsc --noEmit`）：exit `0`（`0` 错误）。
  - `npm run testEgretCircleRef`：exit `0`，**7 / 7** 通过（`16669.39 ms`）。
  - 定向 19 文件测试矩阵：exit `0`，**259 / 259** 通过（`0` 失败，`0` 取消，`0` 跳过，`85987.54 ms`）。
  - 全量 `npm test`：exit `0`，**1179 / 1179** 通过（`0` 失败，`0` 取消，`0` 跳过，`223396.10 ms`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3237` modules，`7.78s`，零 sourcemap 警告）。
- **`dist/` 产物与 Hidden SourceMap 核验**：
  - `dist/index.html`：`hasMap: false`，`preloads: ["/favicon.ico", "/favicon.ico"]`（无 `board-` / `legacy-` / `AllSkins-` 预载）。
  - `dist/assets/*.js`（5 份，均 `hasSourceMappingUrl: false`、`hasLocalhost4000: false`）：`rolldown-runtime-XKyaHtl9.js`（`726 B`）、`index-D_B09rw1.js`（`5,119 B`）、`board-BKrJmdhj.js`（`516,366 B`）、`legacy-CC1bYRqi.js`（`2,715,363 B`，唯一引用 `AllSkins-`）、`core-Csrxbr96.js`（`5,041,727 B`）。
  - `dist/assets/*.js.map`（4 份，均 `version: 3` 且 `hasMappings: true`）：`index-D_B09rw1.js.map`（`10,275 B`，`2` sources）、`board-BKrJmdhj.js.map`（`2,124,443 B`，`52` sources）、`legacy-CC1bYRqi.js.map`（`10,524,917 B`，`417` sources）、`core-Csrxbr96.js.map`（`23,173,457 B`，`2710` sources）。
- **真实 Chrome（`chrome-devtools-local` MCP）E2E 验收**：
  - **Stage A — `vite preview` 生产构建（`http://127.0.0.1:4173/`，`isolatedContext: "phase0e4h-preview"`，tab `97`）**：`<canvas>` `1280×720` 正常挂载；`0` 个 `*.js.map` 请求；`0` 个 `127.0.0.1:4173` 失败请求；`AllSkins-BTNAzpvL.json`（`reqid=15`）晚于 `legacy-CC1bYRqi.js`（`reqid=7`）加载；`0` 个本地 JS 运行时错误（仅远端 `ws_legacy.tinywars.online` 跨域 `/api/bootstrap` CORS 与 `wss://` 握手预期报错）。通过 `window.onerror` 连续触发重复 `preview-err-1`（×2）与 `preview-err-2`：截图确认先展示 `preview-err-1`，第一次 `Escape` 推进至 `preview-err-2`（重复条目已折叠），第二次 `Escape` 关闭 `CommonErrorPanel` 且登录页保持完整。
  - **Stage B — `vite dev`（`http://127.0.0.1:5181/`）+ 本地 `Twgs.MainServer`（`ws://127.0.0.1:4000`）**（`isolatedContext: "phase0e4h-dev"`，tab `98`，单次游客登录 `selfUserId: 1000047`，`authenticated`，`Lobby`）：
    - **场景 1（双轨弹窗队列与 `CommonErrorPanel` 结算闩锁）**：并发入队 `E2E-A1`（Alert）、`E2E-C1`（Confirm）、`E2E-A2`（Alert），初始快照 `activeModalKind: "alert"`、`pendingModalCount: 2`（仅 `CommonAlertPanel` 打开）；依次关闭（`E2E-A1`/`E2E-A2` 按 `Escape`，`E2E-C1` 点击 Cancel，Confirm 按设计忽略 `Escape`），严格 FIFO 推进并按序结算 `["A1-ok", "C1-cancel", "A2-ok"]`。并发入队 `E2E-ERR-1`（×2 重复）与 `E2E-ERR-2`，验证去重折叠为 `pendingErrorCount: 1`；点击 `<canvas>` 外侧遮罩 `(20, 20)` 关闭 `E2E-ERR-1` 后确认双回调 `["ERR1-a", "ERR1-b"]` 均触发且自动推进 `E2E-ERR-2`；按 `Escape` 关闭 `E2E-ERR-2` 触发 `ERR2`，最终快照全空且面板关闭。
    - **场景 2（`RwModel.loadWar` 回放缓存不可变性）**：本地库含 `1` 条真实回放（`replayId: 1`，`normalMapId: 302`，`beforeLen: 11379`）；两次经 `Helpers_GameFlow.gotoReplayWar` 加载并经 Lobby 退出往返后，`unchangedAfterRun1 === true`、`unchangedAfterRun2 === true`、`runsIdentical === true`（`turnIndex: 1`、`playerIndexInTurn: 0`、`tileCount: 300`、`unitCount: 0`），且缓存 `SerialWar` 仍保持 `getSeedRandomInitialState() != null`、`getSeedRandomCurrentState() == null`（实证 `normalMapId` 分支未原地篡改缓存）；打开/关闭 `MapPreviewBridge`（`isOpen: true, isReady: true, cacheUnchanged: true`）正常。
    - **场景 3（WS 重连 ±15% 抖动与热数据同步）**：同步 Chat 后停留 `RwReplayList` 停止 `Twgs.MainServer`，实测退避延迟为 `1142ms`、`2202ms`、`4512ms`、`8813ms`（全部严格落于 `[0.85x, 1.15x]`）；重启服务端后客户端自动重连并重新登录（线上帧解码确认 `48` `MsgUserLoginBySessionToken`、`81` `MsgChatGetAllMessages`、`83` `MsgChatGetAllReadProgressList`），同时 `ReplayIdSetResource.load(null, true)` 自动触发 1 次（`83` 出现 2 次系既有 `src/users/Model.ts:761` 登录调用叠加 `_syncChatOnReconnect()` 静默调用所致）。切至 `CampaignCreateCampaigns` 再次停启服务端，实测退避延迟为 `919ms`、`1980ms`、`4235ms`、`7753ms`、`6879ms`（全部落于 `[0.85x, 1.15x]`），自动重连后触发 `48`、`81`、`83`、`521`（`MsgCampaignGetEnabledCampaignIdArray`）及 `EnabledCampaignIdArrayResource.load(null, true)`（1 次）；全部临时观测钩子在 `finally` 还原并回到 `Lobby`。
    - **场景 4（Creator 流程零回归）**：基于实时 `A0000000` 与 `303` 张启用地图逐一打开真实 Legacy `*CreateSettingsPanel` 并调用 mutator 验证单调 `getRevision()`、`_batchNotify` 单次合并、相等短路与 `goBack()` 正常关闭：`Mcr`（地图 `0`，`rev 1→7`，`notifyCount: 6`，`ruleDelta: 1`，`sameCommentNoop: true`）、`Ccr`（地图 `47`，`rev 1→8`，`notifyCount: 7`，`ruleDelta: 1`，`missingDeleteNoop: true`）、`Scr`（地图 `0`，`rev 1→4`，`notifyCount: 3`，`ruleDelta: 1`，`skinDelta: 1`，`sameCommentNoop: true`）、`Srr`（地图 `6`，`rev 1→4`，`notifyCount: 3`，`ruleDelta: 1`，`sameCommentNoop: true`）。
    - **Stage B 日志核验**：`fetch/xhr/other` `25/25` 返回 `200`/`304`（含 `4` 次 `GET /api/bootstrap` 与 `GET /api/config/A0000000.bin?h=7f152b6cda25`）；控制台除首次探针误传字段的 `msgid=41`（`openData.getTitle is not a function`）与场景 3 刻意停服重连产生的 `ERR_CONNECTION_REFUSED`（×7）外 `0` 报错。
- **清理确认**：已关闭临时 Chrome 标签页 `97`、`98`（保留预存标签页 `4`）；已停止全部临时后台服务（`vite preview` `4173`、`vite dev` `5181` 与各轮 `Twgs.MainServer` `4000`），`manage_task(list)` 为空，三仓均无临时文件残留。
