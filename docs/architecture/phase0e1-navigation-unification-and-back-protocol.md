# Phase 0E-1：全量参数化导航收口、非 URL 路由统一 Back 协议与错误上报加固设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前纯前端 **Phase 0E-1** 的全部设计与实施细节，包括：按业务域参数化合并全量 40 个活跃 `Scene` 面板为强类型 `MainRoute`、彻底删除 `"LobbyShell"` 与 `unloadAllWarsAndOpenCommonPanels()`、`NavigationStore` 混合语义栈与规范父链兜底、核心 `AppSessions_NavigationBackController` 统一仲裁桌面 `Escape` / 移动端 `popstate` 单哨兵（根层 2s 二次返回放行退出）/ Android APK `window.TW_HANDLE_BACK_BUTTON`、混跑期旧模态窗无穿透适配与 `Scene` 层排除 `activeLegacyModalPanelIds`、`LegacyScenePanelSync` 双壳同步与 43 个非同步文件（254 处调用）全量收口、`AppCore` 断线热刷新补全、`PanelOpenDataMap` 全量 `Scene` 补齐（59 → 98）、以及 `AppCore._showErrorText` 安全加固。  
> **对齐状态**：已于 2026-12-28 完成单仓全量代码审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：[phase0a-react-runtime-hardening.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0a-react-runtime-hardening.md)（Phase 0A）、[phase0b-auth-session-reconnect.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0b-auth-session-reconnect.md)（Phase 0B）、[phase0c-core-board-split-and-react-prep.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0c-core-board-split-and-react-prep.md)（Phase 0C）及 Phase 0D-1 ~ 0D-4 均已验收通过。

---

## 1. 背景、目标、已确认的 5 项关键决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端已明确采用 **React + Tailwind 且不做 URL 路由**，Egret 仅保留战场棋盘与交互式地图预览渲染。在执行 `npm install react` 之前，Phase 0E-1 聚焦解决导航、返回协议与前端异常上报的 6 个结构性缺口：

1. **大量 `Scene` 面板绕开 `NavigationStore`**：[Dict.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Dict.ts) 共有 **41 个 `Scene` 层面板**（其中 `BwWarPanel` 已废弃由 `Stages_BoardHost` 接管，活跃共 **40 个**）。当前仅 **13 个**接入 `MainRoute`（另有 5 类 `*War` 替代 `BwWarPanel`），其余 **27 个**（8 个模式主菜单 + 19 个大厅子页）仍由业务代码直调 `GamePanels_Manager.openPanel/closePanel`；[LobbyStartPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyStartPanel.ts) 仍有 **17 处**依赖泛化占位路由 `"LobbyShell"` + `Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels()`。全仓除 `LegacyScenePanelSync.ts` 外共有 **43 个文件、254 处调用**直接操控 `Scene` 面板或 `LobbyTopPanel`/`LobbyBottomPanel`。
2. **缺少真实 `mainStack` 栈语义与快捷直达兜底**：[GameFlow.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/GameFlow.ts) 目前全程使用 `resetRoute`，几乎未使用 `pushRoute`/`popRoute`；退战局、加入房间或通过快捷菜单直达深层页时缺少规范父链兜底。
3. **三端返回键各自为政 + `Scene` 层误标模态窗**：桌面 `Escape`、移动端浏览器侧滑/后退 `popstate` 与 Android APK 物理返回键没有统一仲裁；[Compatibility.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/helpers/Compatibility.ts#L199-L245) 的 `enablePreventBrowserBack()` 只做单次 `history.pushState` 并弹 `A0194`，不消费站内返回；且 [Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L64-L84) 的 `_syncLegacyPanelReport()` 只排除了 `Bottom` 层，**漏排了 `Scene` 层**，导致未来在旧 `Scene` 页上弹 React 弹窗时会误释放 `InputGate` 并屏蔽 `Escape`。
4. **断线热刷新覆盖不全**：[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L384-L410) `_refreshActiveRouteHotResources` 尚未覆盖 `Mrr/Mmr/AtrRoomInfo`、`MpwJoinRoomList`、`MpwMyRoomList` 等新增路由。
5. **Core `PanelOpenDataMap` 未覆盖剩余 39 个 `Scene` 面板**：[PanelOpenDataMap.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/PanelOpenDataMap.ts) 当前仅登记 59 个面板，除 `LobbyPanel` 外其余 **39 个活跃 `Scene` 面板**均未登记（且其 `OpenData` 全部为纯 Core 类型，无 Legacy 依赖）。
6. **`AppCore._showErrorText` 报错私聊无防护**：[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L564-L572) 在 `window.onerror` / `unhandledrejection` 时无条件调用 `Chat_Gateway.reqChatAddMessage(..., Private, AdminUserId)`，接入 React HMR / ErrorBoundary 后存在开发态与死循环刷屏管理员私信的风险。

### 1.2 已确认的 5 项关键决策（2026-12-28）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | `MainRoute` 建模与收口范围 | **方案 B：按业务域参数化合并全量收口** | 全部 40 个活跃 `Scene` 面板 + 5 类 `*War` 收敛为强类型参数化 `MainRoute`（共 **23 个 `type` 值 / 24 个联合分支**，含 `Boot`），彻底删除 `"LobbyShell"` 与 `Helpers_GameFlow.unloadAllWarsAndOpenCommonPanels()`，同步重命名既有 6 个路由（`McrRoomInfo`/`CcrRoomInfo`/`MfrRoomInfo` → `RoomInfo`、`MfrCreateSettings` → `CreateSettings`、`SrrCreateMapList` → `CreateMapList`、`WatchWarList` → `WatchWar`）。 |
| 2 | `mainStack` 栈语义与返回规则 | **方案 A：混合语义栈 + 规范父链兜底** | 层级深入用 `pushRoute`，同级切换/筛选刷新用 `replaceRoute`，跨场景/退战局/加房成功/快捷直达用 `resetStack(buildCanonicalStack(route))` 预填规范父链并配 `getFallbackParentRoute()` 兜底；除 `LobbyMenu{Ww} → LobbyMenu{Mcr}` 外，其余 7 个 `LobbyMenu` 按返回回 `Lobby` 欢迎页，仅 `Boot`/`Login`/`Lobby`/5 类 `*War` 为根层。 |
| 3 | 无 URL 路由 `popstate` 策略 | **方案 A：单哨兵自动重推 + 根层 2s 二次返回放行退出** | 非根层或有可关浮层时消费站内返回并立即重推哨兵；根层首次触发弹 `A0194` Toast 且进入 `2000ms` 放行窗口暂不重推（2s 内二次返回自然退出网页），超时或导航离开根层/打开浮层时自动重装哨兵。 |
| 4 | 混跑期旧模态窗、战局返回与 APK 返回键衔接 | **方案 A：可插拔双钩子 + `TW_HANDLE_BACK_BUTTON`** | Core 新建 `AppSessions_NavigationBackController`，暴露 `legacyModalBackHandler` 与 `warBackHandler`，并挂接 `window.TW_HANDLE_BACK_BUTTON?: () => boolean`；`GamePanels_Manager` 将 `DisplayLayerId.Scene` 排除出 `activeLegacyModalPanelIds` 并暴露 `triggerTopLegacyModalBack()` 给 `LegacyUiShell` 注册（兼容 `_enableKeyEscapeToClosePanel` 与全部 6 个 `_setKeyboardListener` 弹窗，阻断 `CommonBlockPanel` 防穿透）；战局 `Escape` 0E-1 暂放行给 `BwCursorView`（0E-3 接入 `warBackHandler`），战局 `popstate` / APK 返回走根层防误退。 |
| 5 | 配套收口、静态守卫与错误上报加固 | **方案 B：全量收口 + 39 项 `PanelOpenDataMap` + `_showErrorText` 加固** | 全面迁移 43 个非同步文件的 254 处调用并新增静态守卫单测；补齐全部 39 个 `Scene` 面板进 `UiBridges_PanelOpenDataMap`（**59 → 98**）；同时在 `AppCore._showErrorText` 增加开发态跳过、未登录/断连跳过、同错误签名 60s 去重及 `reportErrorsToAdmin` 开关。 |

### 1.3 显式非目标（Non-Goals）
以下事项不属于 Phase 0E-1，**施工时严禁顺手改动**：
- **Phase 0E-2**：[Web.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/egret/Web.ts#L2906-L2936) WebGL Context Lost 修复、`IBoardFieldView` 图层显隐、`BoardCameraBridge` 补口、`MapPreviewHost` 局部 `viewportRect` 评估、`"viewport"` 适配真机验证。
- **Phase 0E-3**：`SpwTopPanel`/`MeTopPanel` 协议副作用上提、`WarHudStore`/`MeEditorStore`、`BwWarHudCoordinator` 拆分、剥离 [BwCursorView.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/baseWar/view/BwCursorView.ts) 业务快捷键（含将战局 `Escape` 接入 `warBackHandler`）、统一 [LocalGateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerWars/LocalGateway.ts) 返回 `Promise`。
- **Phase 0D-5 / 后续三仓**：4 组 `1/100s` 大包分片/摘要改造、只读限流码 `0001` 拉齐、`CommonText.json` 按语言拆包、独立服务端错误上报协议。
- 安装 React / Tailwind / 任何新 npm 依赖；修改 `CommonProto.proto`、`TinyWarsGameServerCs`、`TinyWarsExternals`、任何 `.exml` 皮肤 / `src/assets/resource/AllSkins.json`、`index.html`、`utils/publisher/index.js` 或根 `README.md`。
- 将 `Hud0` 层的弹窗（如 `UserSettingsPanel`、`MmMainMenuPanel`、`CmCampaignListPanel`、`RmCampaignListPanel`、`ChatPanel`）提升为 `MainRoute`（继续保持为 Overlay）。
- 未获明确指令时执行 `git stage` / `git commit`。

---

## 2. 现状全量审计总览与目标架构图

### 2.1 全部 41 个 `Scene` 层面板分类映射表

> **说明**：下表依据 [Dict.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Dict.ts) 逐一核对。`Chrome` 列取值：`Full` = 5 个大厅公共壳（`BroadcastPanel` + `LobbyBackgroundPanel` + `LobbyTopRightPanel` + `LobbyTopPanel` + `LobbyBottomPanel`），`Common` = 3 个大厅子页壳（`BroadcastPanel` + `LobbyBackgroundPanel` + `LobbyTopRightPanel`），`War` = 由 `Stages_BoardHost` 接管。

| # | `Scene` 面板名 | 源码路径（相对 `src/`） | `OpenData` | `esc` 监听 | 新 `MainRoute` 映射 | Chrome | 备注 |
|---|---|---|---|---|---|---|---|
| 1 | `BwWarPanel` | `baseWar/view/BwWarPanel.ts` | `{ war: BaseWar_Model_War.War }` | No | *(废弃，由 5 类 `*War` 替代)* | `War` | 保留定义防皮肤/Dict 抖动，不建路由 |
| 2 | `LobbyPanel` | `lobby/view/LobbyPanel.ts` | `void` | No | `{ type: "Lobby" }` | `Full` | 已在 `PanelOpenDataMap` |
| 3 | `McrMainMenuPanel` | `multiCustomRoom/view/McrMainMenuPanel.ts` | `void` | No | `{ type: "LobbyMenu", menu: "Mcr" }` | `Full` | 新增 |
| 4 | `CcrMainMenuPanel` | `coopCustomRoom/view/CcrMainMenuPanel.ts` | `void` | No | `{ type: "LobbyMenu", menu: "Ccr" }` | `Full` | 新增 |
| 5 | `MfrMainMenuPanel` | `multiFreeRoom/view/MfrMainMenuPanel.ts` | `void` | No | `{ type: "LobbyMenu", menu: "Mfr" }` | `Full` | 新增 |
| 6 | `MmrMainMenuPanel` | `multiMatchRoom/view/MmrMainMenuPanel.ts` | `void` | No | `{ type: "LobbyMenu", menu: "Mmr" }` | `Full` | 新增 |
| 7 | `MrrMainMenuPanel` | `multiRankRoom/view/MrrMainMenuPanel.ts` | `void` | No | `{ type: "LobbyMenu", menu: "Mrr" }` | `Full` | 新增 |
| 8 | `AtrMainMenuPanel` | `autoTourneys/rooms/views/AtrMainMenuPanel.ts` | `void` | No | `{ type: "LobbyMenu", menu: "Atr" }` | `Full` | 新增 |
| 9 | `SpmMainMenuPanel` | `singlePlayerMode/view/SpmMainMenuPanel.ts` | `void` | No | `{ type: "LobbyMenu", menu: "Spm" }` | `Full` | 新增 |
| 10 | `WwMainMenuPanel` | `watchWar/view/WwMainMenuPanel.ts` | `void` | Yes | `{ type: "LobbyMenu", menu: "Ww" }` | `Full` | 返回 `LobbyMenu{Mcr}` |
| 11 | `MpwMyWarListPanel` | `multiPlayerWar/view/MpwMyWarListPanel.ts` | `void` | Yes | `{ type: "MpwMyWarList" }` | `Common` | 已有 |
| 12 | `MpwJoinRoomListPanel` | `multiPlayerWar/view/MpwJoinRoomListPanel.ts` | `{ preferredRoomType, filter }` | Yes | `{ type: "MpwJoinRoomList", preferredRoomType, draftId? }` | `Common` | 新增，`filter` 存 draft |
| 13 | `MpwMyRoomListPanel` | `multiPlayerWar/view/MpwMyRoomListPanel.ts` | `void` | Yes | `{ type: "MpwMyRoomList" }` | `Common` | 新增 |
| 14 | `McrRoomInfoPanel` | `multiCustomRoom/view/McrRoomInfoPanel.ts` | `{ roomId: number }` | Yes | `{ type: "RoomInfo", roomType: "Mcr", roomId }` | `Common` | 原 `McrRoomInfo` 重命名 |
| 15 | `CcrRoomInfoPanel` | `coopCustomRoom/view/CcrRoomInfoPanel.ts` | `{ roomId: number }` | Yes | `{ type: "RoomInfo", roomType: "Ccr", roomId }` | `Common` | 原 `CcrRoomInfo` 重命名 |
| 16 | `MfrRoomInfoPanel` | `multiFreeRoom/view/MfrRoomInfoPanel.ts` | `{ roomId: number }` | Yes | `{ type: "RoomInfo", roomType: "Mfr", roomId }` | `Common` | 原 `MfrRoomInfo` 重命名 |
| 17 | `MmrRoomInfoPanel` | `multiMatchRoom/view/MmrRoomInfoPanel.ts` | `{ roomId: number }` | Yes | `{ type: "RoomInfo", roomType: "Mmr", roomId }` | `Common` | 新增 |
| 18 | `MrrRoomInfoPanel` | `multiRankRoom/view/MrrRoomInfoPanel.ts` | `{ roomId: number }` | Yes | `{ type: "RoomInfo", roomType: "Mrr", roomId }` | `Common` | 新增 |
| 19 | `AtrRoomInfoPanel` | `autoTourneys/rooms/views/AtrRoomInfoPanel.ts` | `{ roomId: number }` | Yes | `{ type: "RoomInfo", roomType: "Atr", roomId }` | `Common` | 新增 |
| 20 | `McrCreateMapListPanel` | `multiCustomRoom/view/McrCreateMapListPanel.ts` | `CreateMapListOpenDraft` | Yes | `{ type: "CreateMapList", mode: "Mcr", draftId? }` | `Common` | 新增 |
| 21 | `CcrCreateMapListPanel` | `coopCustomRoom/view/CcrCreateMapListPanel.ts` | `CreateMapListOpenDraft` | Yes | `{ type: "CreateMapList", mode: "Ccr", draftId? }` | `Common` | 新增 |
| 22 | `ScrCreateMapListPanel` | `singleCustomRoom/view/ScrCreateMapListPanel.ts` | `CreateMapListOpenDraft` | Yes | `{ type: "CreateMapList", mode: "Scr", draftId? }` | `Common` | 新增 |
| 23 | `SrrCreateMapListPanel` | `singleRankRoom/view/SrrCreateMapListPanel.ts` | `CreateMapListOpenDraft` | Yes | `{ type: "CreateMapList", mode: "Srr", draftId? }` | `Common` | 原 `SrrCreateMapList` 重命名 |
| 24 | `McrCreateSettingsPanel` | `multiCustomRoom/view/McrCreateSettingsPanel.ts` | `{ roomCreator: McrRoomCreator }` | Yes | `{ type: "CreateSettings", mode: "Mcr", draftId }` | `Common` | 新增 |
| 25 | `CcrCreateSettingsPanel` | `coopCustomRoom/view/CcrCreateSettingsPanel.ts` | `{ roomCreator: CcrRoomCreator }` | Yes | `{ type: "CreateSettings", mode: "Ccr", draftId }` | `Common` | 新增 |
| 26 | `MfrCreateSettingsPanel` | `multiFreeRoom/view/MfrCreateSettingsPanel.ts` | `{ roomCreator: MfrRoomCreator }` | Yes | `{ type: "CreateSettings", mode: "Mfr", draftId }` | `Common` | 原 `MfrCreateSettings` 重命名 |
| 27 | `ScrCreateSettingsPanel` | `singleCustomRoom/view/ScrCreateSettingsPanel.ts` | `{ warCreator: ScrWarCreator }` | Yes | `{ type: "CreateSettings", mode: "Scr", draftId }` | `Common` | 新增 |
| 28 | `SrrCreateSettingsPanel` | `singleRankRoom/view/SrrCreateSettingsPanel.ts` | `{ warCreator: SrrWarCreator }` | Yes | `{ type: "CreateSettings", mode: "Srr", draftId }` | `Common` | 新增 |
| 29 | `MrrPreviewMapListPanel` | `multiRankRoom/view/MrrPreviewMapListPanel.ts` | `{ hasFog: boolean }` | Yes | `{ type: "PreviewMapList", mode: "Mrr", hasFog }` | `Common` | 新增 |
| 30 | `MmrPreviewMapListPanel` | `multiMatchRoom/view/MmrPreviewMapListPanel.ts` | `{ hasFog: boolean }` | Yes | `{ type: "PreviewMapList", mode: "Mmr", hasFog }` | `Common` | 新增 |
| 31 | `AtrPreviewMapListPanel` | `autoTourneys/rooms/views/AtrPreviewMapListPanel.ts` | `{ tourneyId: number }` | Yes | `{ type: "PreviewMapList", mode: "Atr", tourneyId }` | `Common` | 新增 |
| 32 | `WwOngoingWarsPanel` | `watchWar/view/WwOngoingWarsPanel.ts` | `void` | Yes | `{ type: "WatchWar", tab: "Ongoing" }` | `Common` | 原 `WatchWarList` 重命名 |
| 33 | `WwMakeRequestWarsPanel` | `watchWar/view/WwMakeRequestWarsPanel.ts` | `{ filter: WarFilter \| null }` | Yes | `{ type: "WatchWar", tab: "MakeRequest", draftId? }` | `Common` | 新增 |
| 34 | `WwHandleRequestWarsPanel` | `watchWar/view/WwHandleRequestWarsPanel.ts` | `void` | Yes | `{ type: "WatchWar", tab: "HandleRequest" }` | `Common` | 新增 |
| 35 | `WwDeleteWatcherWarsPanel` | `watchWar/view/WwDeleteWatcherWarsPanel.ts` | `void` | Yes | `{ type: "WatchWar", tab: "DeleteWatcher" }` | `Common` | 新增 |
| 36 | `RwReplayListPanel` | `replayWar/view/RwReplayListPanel.ts` | `ReplayWar_Types.ReplayListOpenData` | Yes | `{ type: "RwReplayList", draftId? }` | `Common` | 已有 |
| 37 | `SpmWarListPanel` | `singlePlayerMode/view/SpmWarListPanel.ts` | `void` | Yes | `{ type: "SpmWarList" }` | `Common` | 已有 |
| 38 | `CampaignCreateCampaignsPanel` | `campaigns/views/CampaignCreateCampaignsPanel.ts` | `void` | Yes | `{ type: "CampaignCreateCampaigns" }` | `Common` | 新增 |
| 39 | `CampaignCreateMapsPanel` | `campaigns/views/CampaignCreateMapsPanel.ts` | `{ campaignId: number }` | Yes | `{ type: "CampaignCreateMaps", campaignId }` | `Common` | 已有 |
| 40 | `RlwCampaignListPanel` | `rogueLike/views/RlwCampaignListPanel.ts` | `void` | Yes | `{ type: "RlwCampaignList" }` | `Common` | 已有（同路由保活） |
| 41 | `RlwCampPanel` | `rogueLike/views/RlwCampPanel.ts` | `void` | Yes | `{ type: "RlwCamp" }` | `Common` | 已有（同路由保活） |

> **计数核对**：
> - 活跃 `Scene` 面板：**40 个**（41 减去废弃的 `BwWarPanel`）；
> - 带 `_enableKeyEscapeToClosePanel` 的活跃 `Scene` 面板：**32 个**；
> - 缺失于 `KnownPanelOpenDataMap` 的活跃 `Scene` 面板：**39 个**（除 `LobbyPanel` 外全部，补齐后 `59 + 39 = 98` 项）。

### 2.2 43 个非同步文件调用点与特殊弹窗审计

- **43 个直接调用 `GamePanels_Manager.openPanel/closePanel` 操控 `Scene` 或 `LobbyTop/BottomPanel` 的非同步文件（合计 254 处调用）**：
  - **39 个 `Scene` 面板**：表 2.1 中除 `BwWarPanel` 与 `RlwCampPanel` 外的全部 39 个 `Scene` 面板（`RlwCampPanel` 已通过 `Helpers_GameFlow.gotoRlwCampaignListPanel()` 返回，只需清理重复 `_enableKeyEscapeToClosePanel` 与切 `goBack()`）。
  - **4 个非 `Scene` 跨面板调用方**：
    - `src/lobby/view/LobbyModePanelHelpers.ts`（12 处）
    - `src/lobby/view/LobbyStartPanel.ts`（17 处 `unloadAllWarsAndOpenCommonPanels` + 17 处 `openPanel`）
    - `src/replayWar/view/RwSearchReplayPanel.ts`（1 处 `RwReplayListPanel`）
    - `src/watchWar/view/WwSearchWarPanel.ts`（1 处 `WwMakeRequestWarsPanel`）
- **全部 6 个使用 `_setKeyboardListener` 的自定义键盘弹窗**（`triggerBackAsEscape()` 必须兼容，不可只看 `_shouldListenKeyEscape`）：
  - `src/baseWar/view/BwProduceUnitPanel.ts`
  - `src/baseWar/view/BwUnitActionsPanel.ts`
  - `src/chat/view/ChatPanel.ts`
  - `src/common/view/CommonConfirmPanel.ts`（依据 `showButtonClose` 或 `callbackOnCancel == null` 决定能否 `Escape` 关闭，否则播禁止音效）
  - `src/common/view/CommonInputIntegerPanel.ts`
  - `src/common/view/CommonInputNullableIntegerPanel.ts`
- **无 Escape/Keyboard 监听的阻塞型旧弹窗**：如 `CommonBlockPanel`，`triggerBackAsEscape()` 必须返回 `"blocked"` 防止移动端侧滑穿透底层。

### 2.3 目标架构与 `popstate` 哨兵状态机图

```mermaid
flowchart TD
    subgraph Inputs["三端返回输入源"]
        ESC["桌面 Escape (keydown capture)"]
        POP["浏览器 / 移动端侧滑 (popstate)"]
        APK["Android APK (window.TW_HANDLE_BACK_BUTTON)"]
        UI["UI 返回按钮 (Helpers_GameFlow.goBack)"]
    end

    subgraph Core["Core 仲裁与导航真相源"]
        BACK["AppSessions_NavigationBackController"]
        NAV["AppSessions_NavigationStore (混合栈 + fallbackParent)"]
        SURF["UiBridges_CanvasSurfaceBridge (Scene 已移出 modalIds)"]
        MAP["UiBridges_MapPreviewBridge"]
        FLOW["Helpers_GameFlow (open / replace / goto / goBack)"]
    end

    subgraph Shells["宿主适配器 (混跑期 → React-First)"]
        LEGACY_MODAL["LegacyUiShell: triggerTopLegacyModalBack()"]
        LEGACY_SCENE["LegacyScenePanelSync (Full / Common 双壳)"]
        WAR_HOOK["warBackHandler (0E-1 空置放行 BwCursorView; 0E-3 接入)"]
        REACT["未来 React Shell (订阅 NavigationStore)"]
    end

    ESC --> BACK
    POP --> BACK
    APK --> BACK
    UI --> FLOW --> BACK

    BACK -->|"1. 旧模态窗"| SURF
    BACK -.->|"popstate / apkBack / ui"| LEGACY_MODAL
    BACK -->|"2. MapPreview"| MAP
    BACK -->|"3. React Overlay"| NAV
    BACK -.->|"4. 战局路由"| WAR_HOOK
    BACK -->|"5. popOrFallback"| NAV
    NAV --> LEGACY_SCENE
    NAV --> REACT
```

```mermaid
sequenceDiagram
    participant U as "用户 / 浏览器历史"
    participant B as "NavigationBackController"
    participant N as "NavigationStore"
    participant T as "Toast (A0194)"

    Note over U,B: 初始化: pushState(__twBackSentinel) -> state = armed
    U->>B: popstate (非根层或有可关浮层)
    B->>B: requestBack("browserPopState") -> "consumed" / "blocked"
    B->>U: 立即 pushState(sentinel) -> 恢复 armed

    U->>B: popstate (根层 Login / Lobby / War 首次)
    B->>T: showToast(A0194) -> "rootWarning"
    Note over U,B: state = awaitingSecondExit (启动 2000ms 定时器，不重推哨兵)
    alt 2s 内再次触发系统返回
        U->>U: 自然离开网页 (无需第 3 次滑动)
    else 2s 内导航离开根层 / 打开浮层
        N->>B: 取消定时器 + pushState(sentinel) -> 恢复 armed
    else 2s 超时无二次返回
        B->>U: 定时器触发 pushState(sentinel) -> 恢复 armed
    end
```

---

## 3. 改造项 1：参数化 `MainRoute`、`NavigationStore` 升级与 `Helpers_GameFlow` 重构

### 3.1 `src/appSessions/NavigationTypes.ts` 精确类型定义

使用纯字符串判别联合（避免 `const enum` 与跨 Barrel 顺序耦合，天然可序列化、易调试）：

```ts
export type LobbyMenuId = "Mcr" | "Ccr" | "Mfr" | "Mmr" | "Mrr" | "Atr" | "Spm" | "Ww";
export type RoomRouteType = "Mcr" | "Ccr" | "Mfr" | "Mmr" | "Mrr" | "Atr";
export type JoinableRoomRouteType = "Mcr" | "Ccr" | "Mfr";
export type CreateMapListMode = "Mcr" | "Ccr" | "Scr" | "Srr";
export type CreateSettingsMode = "Mcr" | "Ccr" | "Mfr" | "Scr" | "Srr";
export type WatchWarTabId = "Ongoing" | "MakeRequest" | "HandleRequest" | "DeleteWatcher";

export interface CreateMapListOpenDraft {
    readonly mapFilter            : AuxiliaryTypes_MapFilter.MapFilter | null;
    readonly mapSorter            : AuxiliaryTypes_AuxiliaryTypes.MapSorter | null;
    readonly usePreviousFilter    : boolean;
    readonly usePreviousPageIndex : boolean;
}

export type BackSource = "escape" | "browserPopState" | "apkBack" | "ui";

export type BackResult =
    | "consumed"
    | "blocked"
    | "yieldToLegacy"
    | "yieldToWar"
    | "rootWarning"
    | "exitAllowed"
    | "noop";

export type LegacyModalBackResult = "consumed" | "blocked" | "none";
```

**全部 23 个 `MainRoute.type` 值 / 24 个联合分支**（彻底移除 `"LobbyShell"` 与旧 6 个路由名）：

```ts
export type MainRoute =
    | { readonly type : "Boot" }
    | { readonly type : "Login" }
    | { readonly type : "Lobby" }
    | { readonly type : "LobbyMenu";               readonly menu : LobbyMenuId }
    | { readonly type : "MultiPlayerWar";          readonly warId? : number | null }
    | { readonly type : "SinglePlayerWar";         readonly slotIndex? : number | null }
    | { readonly type : "ReplayWar";               readonly replayId : number }
    | { readonly type : "HalfwayReplayWar";        readonly warId? : number | null }
    | { readonly type : "MapEditorWar";            readonly slotIndex : number; readonly isReview : boolean }
    | { readonly type : "MpwMyWarList" }
    | { readonly type : "MpwJoinRoomList";         readonly preferredRoomType : JoinableRoomRouteType; readonly draftId? : string | null }
    | { readonly type : "MpwMyRoomList" }
    | { readonly type : "RoomInfo";                readonly roomType : RoomRouteType; readonly roomId : number }
    | { readonly type : "CreateMapList";           readonly mode : CreateMapListMode; readonly draftId? : string | null }
    | { readonly type : "CreateSettings";          readonly mode : CreateSettingsMode; readonly draftId : string }
    | { readonly type : "PreviewMapList";          readonly mode : "Mrr" | "Mmr"; readonly hasFog : boolean }
    | { readonly type : "PreviewMapList";          readonly mode : "Atr"; readonly tourneyId : number }
    | { readonly type : "WatchWar";                readonly tab : WatchWarTabId; readonly draftId? : string | null }
    | { readonly type : "RwReplayList";            readonly draftId? : string | null }
    | { readonly type : "SpmWarList" }
    | { readonly type : "CampaignCreateCampaigns" }
    | { readonly type : "CampaignCreateMaps";      readonly campaignId : number }
    | { readonly type : "RlwCampaignList" }
    | { readonly type : "RlwCamp" };
```

- **`OverlayCloseReason` 扩展**：新增 `"back"`（保留 `"escape"` 供键盘 `Escape` 使用，`"back"` 供 `browserPopState` / `apkBack` / `ui` 使用，既有 `NavigationOverlayCoordinator` `Escape` 用例断言 `"escape"` 零破坏）。

### 3.2 `src/appSessions/NavigationStore.ts` 增强

1. **同步更新 `_freezeRoute`、`_areRoutesEqual` 与 `_collectActiveDraftIds`**：
   - `_collectActiveDraftIds` 必须覆盖全部 **5 类**携带 `draftId` 的路由：`MpwJoinRoomList`、`CreateMapList`、`CreateSettings`、`WatchWar`、`RwReplayList`（以及 `overlayStack` 条目），确保 `SessionDraftStore.retainOnly(...)` 零误删、零泄漏。
2. **新增 `resetStack(routes, options?)`**：
   - 校验 `routes.length > 0`（空数组抛错或回退 `[Boot]`）；逐项 `_freezeRoute`；若 `isStackEqual && removed.length === 0 && !force` 则复用快照；否则原子提交整条 `mainStack` 并取尾项为 `currentRoute`。
   - `resetRoute(route, options)` 改为 `return resetStack([route], options);` 的薄包装。
3. **导出 5 个纯函数语义辅助**：
   - `isRootRoute(route: MainRoute): boolean`：`Boot` / `Login` / `Lobby` / 5 类 `*War` 返回 `true`；其余（含全部 8 个 `LobbyMenu`）返回 `false`。
   - `isWarRoute(route: MainRoute): boolean`：5 类 `*War` 返回 `true`。
   - `isLobbyFullChromeRoute(route: MainRoute): boolean`：`Lobby` 或 `LobbyMenu` 返回 `true`。
   - `getFallbackParentRoute(route: MainRoute): MainRoute | null`（完整规范父级映射表）：
     - `LobbyMenu { menu: "Ww" }` → `{ type: "LobbyMenu", menu: "Mcr" }`
     - 其余 7 个 `LobbyMenu` → `{ type: "Lobby" }`
     - `MpwMyWarList` / `MpwMyRoomList` / `RwReplayList` → `{ type: "LobbyMenu", menu: "Mcr" }`
     - `MpwJoinRoomList { preferredRoomType }` → `{ type: "LobbyMenu", menu: preferredRoomType }`
     - `RoomInfo` → `{ type: "MpwMyRoomList" }`
     - `CreateMapList { mode: "Mcr" | "Ccr" }` → `{ type: "LobbyMenu", menu: mode }`
     - `CreateMapList { mode: "Scr" | "Srr" }` → `{ type: "LobbyMenu", menu: "Spm" }`
     - `CreateSettings { mode: "Mfr" }` → `{ type: "LobbyMenu", menu: "Mfr" }`
     - `CreateSettings { mode: "Mcr" | "Ccr" | "Scr" | "Srr" }` → `{ type: "CreateMapList", mode }`
     - `PreviewMapList { mode }` → `{ type: "LobbyMenu", menu: mode }`
     - `WatchWar` → `{ type: "LobbyMenu", menu: "Ww" }`
     - `SpmWarList` / `CampaignCreateCampaigns` / `RlwCampaignList` → `{ type: "LobbyMenu", menu: "Spm" }`
     - `CampaignCreateMaps` → `{ type: "CampaignCreateCampaigns" }`
     - `RlwCamp` → `{ type: "RlwCampaignList" }`
     - `Boot` / `Login` / `Lobby` / 5 类 `*War` → `null`
   - `buildCanonicalStack(route: MainRoute): readonly MainRoute[]`：沿 `getFallbackParentRoute` 向上拼接并反转得到 `[Lobby, ..., route]`（带 visited Set 防循环守卫）。
   - `popOrFallback(): { readonly moved: boolean; readonly snapshot: NavigationSnapshot }`：
     - 若 `mainStack.length > 1` → `popRoute()`，返回 `{ moved: true, snapshot }`；
     - Else 若存在 `parent = getFallbackParentRoute(currentRoute)` → `replaceRoute(parent)`，返回 `{ moved: true, snapshot }`；
     - Else → 返回 `{ moved: false, snapshot }`。

### 3.3 `src/helpers/GameFlow.ts` 统一导航门面

- **彻底删除** `unloadAllWarsAndOpenCommonPanels()`。
- **3 类语义清晰的公开 API**：

| 语义 | API 函数（`Helpers_GameFlow.*`） | 底层 `NavigationStore` 操作 |
|---|---|---|
| 层级深入 (`push`) | `openLobbyMenu(menu)`（从 `Lobby` 进或 `Mcr→Ww` 走 `push`）、`openMpwMyWarList()`、`openMpwJoinRoomList(preferredRoomType, filter?)`、`openMpwMyRoomList()`、`openRoomInfo(roomType, roomId)`、`openCreateMapList(mode, openData?)`、`openCreateSettings(mode, creator)`、`openPreviewMapList(params)`、`openWatchWar(tab, filter?)`、`openRwReplayList(openData?)`、`openSpmWarList()`、`openCampaignCreateCampaigns()`、`openCampaignCreateMaps(campaignId)`、`openRlwCampaignList()`、`openRlwCamp()` | `pushRoute(route)` |
| 同级替换 / 筛选 (`replace`) | `replaceLobbyMenu(menu)`、`replaceCreateMapList(mode, openData)`、`replaceMpwJoinRoomList(preferredRoomType, filter)`、`replacePreviewMapList(params)`、`replaceWatchWar(tab, filter)`、`replaceRwReplayList(openData)` | `replaceRoute(route)` |
| 跨场景 / 退战局 / 快捷直达 (`resetStack`) | `gotoLogin()`、`gotoLobby()`、`gotoMultiPlayerWar(...)`、`gotoSinglePlayerWar(...)`、`gotoReplayWar(...)`、`gotoHalfwayReplayWar(...)`、`gotoMapEditorWar(...)`、`gotoMyWarListPanel(warType)`、`gotoMpwMyRoomList()`、`gotoRoomInfo(roomType, roomId)`（及兼容包装 `gotoMcrRoomInfoPanel`/`gotoCcrRoomInfoPanel`/`gotoMfrRoomInfoPanel`）、`gotoMfrCreateSettingsPanel(warData)`、`gotoSrrCreateMapListPanel()`、`gotoCampaignCreateMapsPanel(campaignId)`、`gotoRwReplayListPanel(openData?)`、`gotoWatchWarListPanel()`、`gotoRlwCampaignListPanel()`、`gotoRlwCampPanel()` | 先 `_unloadAllWars()`，再 `resetStack(buildCanonicalStack(route), { force: true })` 并播大厅 BGM（战局页播 CO/ME BGM） |
| 统一返回 | `goBack(): BackResult` | 调用 `AppSessions_NavigationBackController.requestBack("ui")` |

> **兼容守卫提醒**：[roguelike-m6-regression.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/roguelike-m6-regression.test.mjs#L801-L838) 使用正则直接断言 `GameFlow.ts` 中 `export function gotoRlwCampPanel(): void { ... }` 与 `export function gotoRlwCampaignListPanel(): void { ... }` 函数体内包含 `"RlwCamp"` 与 `"RlwCampaignList"` 字面量；施工时必须保留这两个具名导出函数且保持字面量可见。

---

## 4. 改造项 2：统一 Back 协议（`NavigationBackController`）、`popstate` 哨兵与旧壳/APK 衔接

### 4.1 模块落点与 Barrel 顺序
- 新建 Core 模块 `src/appSessions/NavigationBackController.ts`（导出别名 `AppSessions_NavigationBackController`）。
- 在 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L488-L489) **紧随 `AppSessions_LocalSettingsController` 之后（L490）**导出，确保晚于 `Helpers_Compatibility`（L368）、`AppSessions_NavigationOverlayCoordinator`（L387）、`Lang_Utils`（L393）、`Sounds_SoundPlayer`（L488）；默认适配器函数均惰性调用，**零 TDZ**。
- [NavigationOverlayCoordinator.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/NavigationOverlayCoordinator.ts#L69-L103) 保留 `InputGate` 模态锁同步（`_syncModalBlocker`）与 `createOverlayBackedOverride`，其 `_onDomKeydown` 的 `Escape` 仲裁直接委托给 `AppSessions_NavigationBackController.handleDomEscape(event)`（单点唯一监听，避免重复处理，且兼容既有单测）。

### 4.2 精确优先级链（`requestBack(source: BackSource): BackResult`）

| 优先级 | 条件 | `source === "escape"` | `source === "browserPopState" \| "apkBack" \| "ui"` |
|---|---|---|---|
| 1 | `CanvasSurfaceBridge.activeLegacyModalPanelIds.length > 0` | 返回 `"yieldToLegacy"`（**不** `preventDefault`，放行给 `Keyboard_KbManager`） | 调用 `legacyModalBackHandler()`；若未注册返回 `"blocked"`，否则原样返回 `"consumed"` / `"blocked"`（**绝不穿透到下层 Scene**） |
| 2 | `CanvasSurfaceBridge.isMapPreviewActive` | 若顶层 `overlay` 为 `blocking && !dismissibleByEscape` → `"blocked"`；否则 `MapPreviewBridge.close()` → `"consumed"` | 同左 |
| 3 | `overlayStack` 非空 | 自顶向下扫描：遇 `blocking && !dismissibleByEscape` → `"blocked"`；遇 `dismissibleByEscape` → `closeOverlay(id, "escape")` → `"consumed"` | 同左（close reason 用 `"back"`） |
| 4 | `NavigationStore.isWarRoute(currentRoute)` | 若注册 `warBackHandler` 且返回 `"consumed"` / `"blocked"` 则结束；否则返回 `"yieldToWar"`（**0E-1 暂放行给 `BwCursorView._onKeyboard`**） | 若注册 `warBackHandler` 且返回 `"consumed"` / `"blocked"` 则结束；否则 `ui` 返回 `"noop"`，`browserPopState` / `apkBack` 转入优先级 6 根层防误退（**绝不退出战局**） |
| 5 | `!NavigationStore.isRootRoute(currentRoute)` | `popOrFallback()` 若 `moved`：播 `ButtonCancel01` → `"consumed"` | `popOrFallback()` 若 `moved`：非 `"ui"` 源播 `ButtonCancel01`（防按钮双重音效）→ `"consumed"` |
| 6 | 根层（`Boot`/`Login`/`Lobby`/战局兜底） | 返回 `"noop"`（桌面不弹退出提示） | `ui` → `"noop"`；`browserPopState` → 2s 二次退出状态机（首次 `"rootWarning"` 弹 `A0194`，2s 内二次 `"exitAllowed"`）；`apkBack` → `"exitAllowed"`（交还原生） |

> **声音规范**：`Escape` 与系统返回消费场景退栈时自动播 `Sounds_Constants.ShortSfxCode.ButtonCancel01`；`source === "ui"` 不在此处重复播音（由 `UiButton` 自身取消音效处理）。

### 4.3 `popstate` 单哨兵自动重推状态机

- **状态变量**：
  - `_sentinelState: "inactive" | "armed" | "awaitingSecondExit"`
  - `_exitWindowTimer: ReturnType<typeof setTimeout> | null`
  - `ROOT_EXIT_WINDOW_MS = 2000`
  - `SENTINEL_STATE = Object.freeze({ __twBackSentinel: true })`
- **转移规则**：
  1. `installBrowserBackSentinel()`：调用 `adapter.pushSentinel(SENTINEL_STATE)`，置 `"armed"`；订阅 `NavigationStore` 与 `CanvasSurfaceBridge`（仅监听从根层离开或打开浮层）。
  2. `popstate` 事件到达：
     - 调用 `const result = requestBack("browserPopState")`。
     - 若 `result === "rootWarning"`：弹 `UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0194))`，置 `"awaitingSecondExit"`，启动 `2000ms` 定时器（**此时不重推哨兵**，保证 2s 内二次返回直接退出网页）；定时器超时后若仍为 `"awaitingSecondExit"`，重推哨兵并恢复 `"armed"`。
     - 若 `result === "consumed" | "blocked" | "noop"`：清除任何遗留定时器，立即 `adapter.pushSentinel(SENTINEL_STATE)` 并恢复 `"armed"`。
     - 若 `result === "exitAllowed"`：不做重推，交由浏览器自然退出。
  3. 当处于 `"awaitingSecondExit"` 时，若用户导航离开根层（`!isRootRoute(currentRoute)`）或打开 `Overlay` / `MapPreview`，立即清除定时器、重推哨兵并恢复 `"armed"`。
- **与 `Helpers_Compatibility` / `AppCore` 衔接**：
  - 保留 `Helpers_Compatibility.enablePreventBrowserBack` 既有导出以兼容 `tests/compatibility.test.mjs`，无 URL 路由壳不再通过它拦截返回；
  - [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L98-L101) `AppCoreBootstrapOptions` 新增 `enableBrowserBackSentinel?: boolean`（**无 URL 路由下默认 `true`**），在 `bootstrap()` 安装并在 `resetForTest()` 卸载；
  - `LegacyUiShell.ts` 移除旧 `preventBrowserBack: true` 传参（默认即启用新哨兵）。
- **可测试适配器 `NavigationBackControllerRuntimeAdapter`**：注入 `pushSentinel`、`addPopStateListener`、`bindWindowBackHook`、`setTimer`、`clearTimer`、`showToast`、`playCancelSfx`、`closeMapPreview`、`getNavigationSnapshot`、`subscribeNavigation`、`getCanvasSurfaceSnapshot`、`subscribeCanvasSurface`，并支持 `setRuntimeAdapterForTest` / `resetForTest`。

### 4.4 Android APK 返回键契约
- 在 [src/global.d.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/global.d.ts) `Window` 接口新增可选声明：
  ```ts
  TW_HANDLE_BACK_BUTTON? : () => boolean;
  ```
- `NavigationBackController.install()` 绑定 `window.TW_HANDLE_BACK_BUTTON = () => handleNativeBack()`（返回 `true` 当且仅当 `requestBack("apkBack")` 为 `"consumed" | "blocked"`；返回 `false` 表示根层交回原生 Android）。
- 卸载 / `resetForTest()` 时仅当 `window.TW_HANDLE_BACK_BUTTON === selfWrapper` 才删除，防止误清测试或外部注入。

### 4.5 `GamePanels_Manager`、`UiPanel` 与 `LegacyUiShell` 混跑期适配

1. **修复 `Scene` 层误计入 `activeLegacyModalPanelIds` 的 Bug**（[Manager.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Manager.ts#L64-L84)）：
   ```ts
   foregroundPanelIds.push(panelId);
   if ((config.layer !== Graphics_Constants.DisplayLayerId.Scene) && (!_modalExemptPanelIdSet.has(panelId))) {
       modalPanelIds.push(panelId);
   }
   ```
   - `Scene` 层旧面板继续留在 `foregroundPanelIds`（保证 `shouldYieldOpaquePage` 语义不变），但**不再**污染 `modalPanelIds`！
2. **新增 `UiPanel.triggerBackAsEscape(): "consumed" | "blocked"`**（并同步在 [IUiPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/ui/interfaces/IUiPanel.ts) 声明）：
   - 若 `this._shouldListenKeyEscape`：执行 `_callbackOnKeyEscape()` 或播放 `ButtonCancel01` + `this.closePanel()`，返回 `"consumed"`；
   - Else 若 `const kb = this._getKeyboardListener()` 存在（覆盖全部 6 个 `_setKeyboardListener` 弹窗）：**单面板隔离调用** `kb.callback.call(kb.thisObject, { newKeys: new Set([Escape]), allKeys: new Set([Escape]), isHandled: false })`；若 `eventData.isHandled` 为 `true` 返回 `"consumed"`，否则 `"blocked"`（**严禁**广播给全局 `Keyboard_KbManager`，避免穿透 `CommonBlockPanel` 或误触发 `BwCursorView`）；
   - Else（如 `CommonBlockPanel`）→ 返回 `"blocked"`。
3. **新增 `GamePanels_Manager.triggerTopLegacyModalBack(): "consumed" | "blocked" | "none"`**：
   - 在 `_runningEntryDict` 中记录递增 `_openSeq`（仅在 `open` 新建/缓存打开时更新，运行中刷新不重排）；
   - 筛选 `entry.kind === "legacy"` 且 `layer !== Bottom`、`layer !== Scene`、不在 `_yieldExemptPanelIdSet`、不在 `_modalExemptPanelIdSet` 的面板；
   - 无候选返回 `"none"`；按 `config.layer` 降序 + `_openSeq` 降序取最顶层面板并调用 `entry.panel.triggerBackAsEscape()`。
4. **`LegacyUiShell.install()` / `uninstallForTest()` 接线**：
   - 安装时调用 `AppSessions_NavigationBackController.setLegacyModalBackHandler(() => GamePanels_Manager.triggerTopLegacyModalBack())` 并保存返回的取消句柄，卸载时释放。

---

## 5. 改造项 3：`LegacyScenePanelSync` 全面接管、43 个文件收口与 `AppCore` 热刷新补全

### 5.1 [LegacyScenePanelSync.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/LegacyScenePanelSync.ts) 双壳同步架构

- 移除 `case "LobbyShell"`；
- 抽出两个清晰的 Chrome 同步助手：
  - `_syncLobbyFullChromeScene(targetPanel, openData)`：保留并打开 `[BroadcastPanel, LobbyBackgroundPanel, LobbyTopRightPanel, LobbyTopPanel, LobbyBottomPanel, targetPanel]`（在 `Lobby` 与 8 个 `LobbyMenu` 之间互切时 **5 个公共壳零关闭、零重开、零闪烁**）；
  - `_syncLobbyCommonChromeScene(targetPanel, openData)`：保留 `[BroadcastPanel, LobbyBackgroundPanel, LobbyTopRightPanel, targetPanel]`，关闭 `LobbyTopPanel`/`LobbyBottomPanel` 与旧 Scene，打开 3 个公共壳 + 目标面板（保留 `RlwCampaignListPanel` / `RlwCampPanel` 同路由不重开行为）。
- 完整覆盖全部 **23 个 `MainRoute.type`**：
  - `CreateMapList`：`draftId` 缺省时使用 `{ mapFilter: null, mapSorter: null, usePreviousFilter: true, usePreviousPageIndex: true }`；
  - `MpwJoinRoomList`：`draftId` 缺省时 `{ preferredRoomType: route.preferredRoomType, filter: null }`；
  - `WatchWar`：`MakeRequest` 分支缺省 `{ filter: null }`，其余 3 个 tab 传 `void 0`；
  - `CreateSettings`：从 `SessionDraftStore` 取出对应 Creator（`Mcr`/`Ccr`/`Mfr`/`Scr`/`Srr`），若缺失则打 `Logger.warn` 并安全回退 `gotoLobby()` / 对应父页（不抛未捕获异常）。
- **保持按引用比较 `if (route === _lastSyncedRoute) return;`**（确保同路由筛选/排序/雾图切换时能重新下发新 `OpenData` 刷新列表）。

### 5.2 43 个非同步文件全量迁入动作汇总

| 分组 | 文件数 | 代表文件 | 统一改造动作 |
|---|---|---|---|
| `LobbyPanel` 与 `LobbyModePanelHelpers` | 2 | `LobbyPanel.ts`、`LobbyModePanelHelpers.ts` | `LobbyPanel` 切主菜单改 `openLobbyMenu(...)`；`LobbyModePanelHelpers` 改 `replaceLobbyMenu(...)` |
| `LobbyStartPanel` | 1 | `LobbyStartPanel.ts` | 全部 17 处 `unloadAllWarsAndOpenCommonPanels() + openPanel(...)` 改调 `Helpers_GameFlow.goto*` 并 `this.closePanel()` |
| 8 个模式主菜单 | 8 | `{Mcr,Ccr,Mfr,Mmr,Mrr,Atr,Spm,Ww}MainMenuPanel.ts` | 移除全部手动 `closePanel(LobbyTop/BottomPanel)`；互切改 `replaceLobbyMenu`；进子页改 `open*`；`WwMainMenuPanel` 移除重复 `_enableKeyEscapeToClosePanel` 且 `_onTouchedBtnBack` 改 `goBack()` |
| 6 类房间详情 | 6 | `{Mcr,Ccr,Mfr,Mmr,Mrr,Atr}RoomInfoPanel.ts` | 移除重复 Escape 监听；返回改 `goBack()`；退房/被踢/房主删房回调改 `replaceRoute({ type: "MpwMyRoomList" })`（防止已销毁房间留在栈上） |
| 4 类选图 + 5 类建房设置 | 9 | `{Mcr,Ccr,Scr,Srr}CreateMapListPanel.ts`、`{Mcr,Ccr,Mfr,Scr,Srr}CreateSettingsPanel.ts` | 筛选/排序/`Mcr↔Ccr`/`Srr↔Scr` 改 `replaceCreateMapList`；进设置改 `openCreateSettings`（push）；全部移除重复 Escape 监听、返回改 `goBack()` |
| 3 类预览地图 | 3 | `{Mrr,Mmr,Atr}PreviewMapListPanel.ts` | 切雾图 / 切届数改 `replacePreviewMapList`；移除重复 Escape 监听、返回改 `goBack()` |
| 列表与观战/战役/肉鸽 | 12 | `MpwJoinRoomListPanel`、`MpwMyRoomListPanel`、`MpwMyWarListPanel`、`RwReplayListPanel`、`SpmWarListPanel`、`CampaignCreate{Campaigns,Maps}Panel`、`RlwCampaignListPanel`、`Ww{Ongoing,MakeRequest,HandleRequest,DeleteWatcher}WarsPanel` | `MpwJoinRoomList` 筛选改 `replaceMpwJoinRoomList`、加房成功改 `gotoRoomInfo`（规范父链回到 `MpwMyRoomList`）；全部移除重复 Escape 监听、返回改 `goBack()` |
| 2 个搜索筛选弹窗 | 2 | `RwSearchReplayPanel.ts`、`WwSearchWarPanel.ts` | 确认筛选改 `replaceRwReplayList(filter)` / `replaceWatchWar("MakeRequest", filter)` 并关闭自身弹窗 |
| *(附加 1 个)* `RlwCampPanel` | *(+1)* | `rogueLike/views/RlwCampPanel.ts` | 移除重复 `_enableKeyEscapeToClosePanel`，`_onTouchedBtnBack` 改 `Helpers_GameFlow.goBack()`（保留 `gotoRlwCampaignListPanel()` 供外部与测试使用） |

### 5.3 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L384-L410) `_refreshActiveRouteHotResources` 补全

替换旧 `McrRoomInfo`/`CcrRoomInfo`/`MfrRoomInfo`/`WatchWarList` 分支为参数化路由，并补齐缺口：
- `case "RoomInfo"`：按 `route.roomType` 分发刷新全部 **6 类**房间热资源（`Mcr`/`Ccr`/`Mfr` 刷 `RoomPlayerInfoResource`，`Mrr`/`Mmr`/`Atr` 刷 `RoomInfoResource`）；
- `case "MpwJoinRoomList"`：刷 `Mcr`/`Ccr`/`Mfr` 的 joinable room id 列表（触发对应 `Proxy.req*GetJoinableRoomIdArray()`）；
- `case "MpwMyRoomList"`：刷全部 6 类 `joinedRoomIdArray`；
- `case "WatchWar"`：保持原 `WatchWarList` 刷新（`WatchIncomingInfoResource`/`WatchOutgoingInfoResource` 标脏重拉 + `reqMpwWatchGetOngoingWarIdArray()`）；
- 既有 `MpwMyWarList`、`SpmWarList` 保持不变。

---

## 6. 改造项 4：`PanelOpenDataMap` 全量 `Scene` 补齐（59 → 98）与 `AppCore._showErrorText` 加固

### 6.1 `src/uiBridges/PanelOpenDataMap.ts` 新增 39 个 `Scene` 面板

全部 39 个新增项的 `OpenData` 均已逐一核实为纯 Core 类型（无需引入任何 Board 或 Legacy 符号），直接接受 [Dict.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gamePanels/Dict.ts#L789) 编译期双向防漂移断言校验：

- **8 个主菜单（`void`）**：`McrMainMenuPanel`、`CcrMainMenuPanel`、`MfrMainMenuPanel`、`MmrMainMenuPanel`、`MrrMainMenuPanel`、`AtrMainMenuPanel`、`SpmMainMenuPanel`、`WwMainMenuPanel`。
- **列表与房间（11 个）**：
  - `MpwMyWarListPanel : void`、`MpwMyRoomListPanel : void`、`SpmWarListPanel : void`
  - `MpwJoinRoomListPanel : { preferredRoomType: MultiPlayerRooms_Constants.MultiPlayerRoomType; filter: AuxiliaryTypes_RoomFilter.RoomFilter | null }`
  - `{Mcr,Ccr,Mfr,Mmr,Mrr,Atr}RoomInfoPanel : { roomId: number }`
  - `RwReplayListPanel : ReplayWar_Types.ReplayListOpenData`
- **选图与建房设置（9 个）**：
  - `{Mcr,Ccr,Scr,Srr}CreateMapListPanel : AppSessions_NavigationTypes.CreateMapListOpenDraft`（与表 2.1 字段完全等价）
  - `McrCreateSettingsPanel : { roomCreator: MultiCustomRoom_Model_McrRoomCreator.McrRoomCreator }`
  - `CcrCreateSettingsPanel : { roomCreator: CoopCustomRoom_Model_CcrRoomCreator.CcrRoomCreator }`
  - `MfrCreateSettingsPanel : { roomCreator: MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator }`
  - `ScrCreateSettingsPanel : { warCreator: SingleCustomRoom_Model_ScrWarCreator.ScrWarCreator }`
  - `SrrCreateSettingsPanel : { warCreator: SingleRankRoom_Model_SrrWarCreator.SrrWarCreator }`
- **预览地图、观战、战役与肉鸽（11 个）**：
  - `MrrPreviewMapListPanel : { hasFog: boolean }`、`MmrPreviewMapListPanel : { hasFog: boolean }`、`AtrPreviewMapListPanel : { tourneyId: number }`
  - `WwOngoingWarsPanel : void`、`WwHandleRequestWarsPanel : void`、`WwDeleteWatcherWarsPanel : void`
  - `WwMakeRequestWarsPanel : { filter: AuxiliaryTypes_WarFilter.WarFilter | null }`
  - `CampaignCreateCampaignsPanel : void`、`CampaignCreateMapsPanel : { campaignId: number }`
  - `RlwCampaignListPanel : void`、`RlwCampPanel : void`

*(注：上面列举 `MpwMyWarListPanel` 等 39 项精准对应表 2.1 中除 `BwWarPanel` 与 `LobbyPanel` 外的全部 39 个活跃 `Scene` 面板，总数 `59 + 39 = 98` — `Ww*` 4 + `Preview` 3 + `Campaign` 2 + `Rlw` 2 + `CreateSettings` 5 + `CreateMapList` 4 + `RoomInfo` 6 + `Mpw*`/`Spm*`/`Rw*` 5 + `MainMenu` 8 = **39**。)*

### 6.2 `src/appSessions/AppCore.ts` `_showErrorText` 安全加固

1. `AppCoreBootstrapOptions` 新增可选字段：
   ```ts
   /**
    * 为 true 时在生产环境已登录状态下将未捕获异常摘要去重上报至管理员私聊。
    * 默认为 true（开发态 isDevelopClient() 下自动跳过）。
    */
   reportErrorsToAdmin? : boolean;
   ```
2. 常量与模块状态：
   - `_ERROR_REPORT_COOLDOWN_MS = 60_000`
   - `_ERROR_REPORT_CACHE_LIMIT = 64`
   - `_ERROR_SIGNATURE_MAX_LEN = 160`
   - `_reportErrorsToAdmin = true`
   - `_recentErrorReportTimes = new Map<string, number>()`（`resetForTest()` 清空并恢复 `_reportErrorsToAdmin = true`）。
3. `_showErrorText(text: string)` 执行逻辑：
   - **始终保留** `console.warn(text)` 与 `UiBridges_AppUiBridge.showError(text)`；
   - 发送 `Chat_Gateway.reqChatAddMessage(..., Private, AdminUserId)` 前依次校验 4 道守卫：
     1. `_reportErrorsToAdmin === true`；
     2. `!Helpers_AppEnv.isDevelopClient()`；
     3. `Users_Model.getIsLoggedIn() && AppSessions_NetworkStore.getSnapshot().status === "connected"`；
     4. 归一化签名（取 `text.slice(0, 160)` 并折叠 `:\d+:\d+` 行列号噪音），距离上次上报超过 `60_000ms`（超过 `64` 条时按 insertion order 淘汰最老记录）。

---

## 7. 受影响既有测试、新增静态守卫与关键坑点预警

### 7.1 受影响既有测试清单

| 测试文件 | 行号 / 关注点 | 调整要点 |
|---|---|---|
| [tests/panel-open-data-map.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/panel-open-data-map.test.mjs#L69) | L69 断言数量 `59` | 更新为 `98` |
| [tests/navigation-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/navigation-store.test.mjs) | 29 处旧路由名与 `LobbyShell` 用例（L44, L55, L565, L671, L797-803） | 切换为新参数化路由（`RoomInfo`/`CreateSettings`/`CreateMapList`/`WatchWar`/`LobbyMenu`），补充 `resetStack`、`isRootRoute`、`getFallbackParentRoute`、`buildCanonicalStack`、`popOrFallback`、`draftId` GC 覆盖与双壳同步测试 |
| [tests/reconnect-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/reconnect-sync.test.mjs#L331-L343) | L331–343 旧路由名 | 改为 `RoomInfo`（覆盖 6 类 `roomType`）与 `WatchWar`，并补测 `MpwJoinRoomList`、`MpwMyRoomList` |
| [tests/roguelike-m6-regression.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/roguelike-m6-regression.test.mjs#L121-L123) | L121–123, L702, L769, L801–838 | 保留 `gotoRlwCampPanel` / `gotoRlwCampaignListPanel` 字面量；移除对已删除 `unloadAllWarsAndOpenCommonPanels` 的 mock/断言（改为验证不调用旧接口或确认新 `NavigationStore` 路由） |
| [tests/navigation-overlay-coordinator.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/navigation-overlay-coordinator.test.mjs) | `Escape` 委托链路 | 保持既有行为 100% 通过，验证 `Escape` 委托 `NavigationBackController` 无双重监听 |
| [tests/dom-host.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/dom-host.test.mjs#L491-L701) | `activeLegacyModalPanelIds` | 补充 `DisplayLayerId.Scene` 面板计入 `foregroundPanelIds` 但不计入 `modalPanelIds` 的断言 |
| [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs) | `preventBrowserBack` 与 `LegacyUiShell` 断言（L418–490, L941–985, L1413, L1562） | 对齐新 `enableBrowserBackSentinel` 选项与默认行为；新增 `_showErrorText` 4 道守卫单测 |
| [tests/compatibility.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/compatibility.test.mjs) | `enablePreventBrowserBack` 单测 | 保持向后兼容、预期零破坏 |

### 7.2 新增专项测试与静态守卫
1. **`tests/navigation-back-controller.test.mjs`**：
   - 全优先级矩阵：旧模态窗（`escape` 放行、`popstate`/`apkBack`/`ui` 走 `legacyModalBackHandler` 区分 `consumed`/`blocked` 不穿透）、`MapPreview`、React Overlay（blocking 拦截 / dismissible 关闭并区分 `escape`/`back`）、战局路由（`escape` 放行 `yieldToWar`、`popstate` 根层拦截、`warBackHandler` 覆盖）、非根层 `MainRoute` 退栈 + `fallbackParent` + 音效去重；
   - `popstate` 哨兵状态机：非根层重推、根层首次 `A0194` 不重推、2s 超时重推、2s 内离开根层/开浮层取消定时器并重推、2s 内二次触发返回 `exitAllowed`；
   - `window.TW_HANDLE_BACK_BUTTON`：非根层返回 `true`、根层返回 `false`、卸载时保护非自身引用。
2. **`tests/scene-navigation-boundary.test.mjs`**：
   - 静态扫描 `src/**/*.ts`（白名单仅 `src/uiBridges/LegacyScenePanelSync.ts`、`src/gamePanels/Dict.ts`、`src/uiBridges/LegacyUiShell.ts`、`src/internalLegacy.ts`）：
     - 禁止任何其他文件直接 `GamePanels_Manager.openPanel/closePanel` 操控 40 个活跃 `Scene` 面板或 `LobbyTopPanel`/`LobbyBottomPanel`；
     - 禁止全仓 `src/**` 残留 `"LobbyShell"` 或 `unloadAllWarsAndOpenCommonPanels`；
     - 禁止任意活跃 `Scene` 面板残留 `_enableKeyEscapeToClosePanel`（全部 32 个带 Escape 监听的活跃 `Scene` 面板均由 `NavigationBackController` 统一接管）。

### 7.3 关键坑点提前预警（6 条）
1. **Barrel TDZ 顺序**：`AppSessions_NavigationBackController` 必须排在 `src/internal.ts` 中 `Sounds_SoundPlayer` 与 `Lang_Utils` 之后（L490），且所有适配器引用惰性封装在函数体里。
2. **`Scene` 层从 `modalPanelIds` 移除但保留 `foregroundPanelIds`**：防止混跑期旧 `Scene` 页上弹 React 弹窗失锁，同时保持 `shouldYieldOpaquePage` 视觉让位正确。
3. **禁止双重播音**：旧 Scene 面板返回按钮自带 `UiButton` 的 `ButtonCancel01` 音效，故 `requestBack("ui")` 消费退栈时**不可**再播一次取消音效。
4. **守卫测试字面量兼容**：`roguelike-m6-regression.test.mjs:801-838` 正则匹配 `gotoRlwCampPanel()` 与 `gotoRlwCampaignListPanel()` 源码，必须保留具名导出函数与 `"RlwCamp"` / `"RlwCampaignList"` 字面量，并在 `LegacyScenePanelSync` 保留同路由保活。
5. **隔离触发自定义键盘弹窗 Escape**：严禁通过全局 `Keyboard_KbManager` 合成广播 Escape，防止穿透 `CommonBlockPanel` 或误触发 `BwCursorView`。
6. **同路由参数更新**：`CreateMapList` 筛选/排序与 `PreviewMapList` 切雾图等场景 `route.type` 不变但引用变化，`LegacyScenePanelSync` 必须保留 `route !== _lastSyncedRoute` 判定以重新同步 `OpenData`。

---

## 8. 分阶段实施清单与全量验收方案

### Phase 1：Core 路由模型、混合栈与 `PanelOpenDataMap` 全量 Scene 补齐
1. 更新 `src/appSessions/NavigationTypes.ts`（删除 `LobbyShell`，落地 23 个 `type` / 24 个分支参数化 `MainRoute`、辅助类型及 `OverlayCloseReason` `"back"`）。
2. 更新 `src/appSessions/NavigationStore.ts`（`_freezeRoute` / `_areRoutesEqual` / `_collectActiveDraftIds` 覆盖 5 类 `draftId`、新增 `resetStack` / `isRootRoute` / `isWarRoute` / `isLobbyFullChromeRoute` / `getFallbackParentRoute` / `buildCanonicalStack` / `popOrFallback`）。
3. 补齐 `src/uiBridges/PanelOpenDataMap.ts` 全部 39 个 `Scene` 面板（59 → 98），通过 `Dict.ts` 编译期双向断言验证。

### Phase 2：统一 Back 协议、`popstate` 哨兵、APK 钩子与 `AppCore` 错误上报加固
1. 新建 `src/appSessions/NavigationBackController.ts` 并在 `src/internal.ts` L490 导出。
2. 更新 `src/global.d.ts` 新增可选 `TW_HANDLE_BACK_BUTTON?: () => boolean;`。
3. 改造 `src/appSessions/NavigationOverlayCoordinator.ts`（`Escape` 委托 `NavigationBackController`）。
4. 改造 `src/appSessions/AppCore.ts`（`enableBrowserBackSentinel` 默认 `true`、`_refreshActiveRouteHotResources` 覆盖 6 类 `RoomInfo`/`MpwJoinRoomList`/`MpwMyRoomList`/`WatchWar`、`_showErrorText` 4 道守卫）。
5. 改造 `src/gamePanels/Manager.ts`（`Scene` 移出 `modalPanelIds`、`_openSeq`、`triggerTopLegacyModalBack`）、`src/ui/interfaces/IUiPanel.ts`、`src/ui/components/UiPanel.ts`（`triggerBackAsEscape`）及 `src/uiBridges/LegacyUiShell.ts`（注册/卸载 `legacyModalBackHandler`）。

### Phase 3：`Helpers_GameFlow`、`LegacyScenePanelSync` 与 43 个业务文件全量收口
1. 重构 `src/helpers/GameFlow.ts`（移除 `unloadAllWarsAndOpenCommonPanels`，补齐 `open*`/`replace*`/`goto*`/`goBack` 三语义门面）。
2. 重构 `src/uiBridges/LegacyScenePanelSync.ts`（Full/Common 双壳同步、覆盖全部 23 个 `MainRoute.type`、`draftId` 安全兜底）。
3. 迁移第 5.2 节全部 43 个非同步文件（+ `RlwCampPanel` 清理重复 Escape 监听），移除全部 254 处手动 Scene / `LobbyTop/BottomPanel` 调用与 32 处重复 `_enableKeyEscapeToClosePanel`。

### Phase 4：测试升级、静态守卫、全量回归与真机浏览器验收
1. 更新第 7.1 节列出的全部受影响既有测试。
2. 新增 `tests/navigation-back-controller.test.mjs` 与 `tests/scene-navigation-boundary.test.mjs`。
3. 运行全量校验命令（PowerShell，目录 `d:\Project\TinyWars\TinyWarsClientInVite`）：
   ```powershell
   npm run check
   npm test
   npm run testEgretCircleRef
   npx eslint src/appSessions/NavigationTypes.ts src/appSessions/NavigationStore.ts src/appSessions/NavigationBackController.ts src/appSessions/NavigationOverlayCoordinator.ts src/appSessions/AppCore.ts src/helpers/GameFlow.ts src/uiBridges/LegacyScenePanelSync.ts src/uiBridges/PanelOpenDataMap.ts src/uiBridges/LegacyUiShell.ts src/gamePanels/Manager.ts
   npm run build
   ```
4. **真机浏览器验收要点**（`chrome-devtools-local` MCP + 本地 `Twgs.MainServer` + MySQL）：
   - **双壳零闪烁与完整栈链路**：`Lobby` ↔ 8 个 `LobbyMenu` 互切确认 `LobbyTopPanel`/`LobbyBottomPanel` 无关闭重开；深入 `McrCreateMapList → McrCreateSettings`、`MpwMyRoomList → RoomInfo(6 类)`、`CampaignCreateCampaigns → CampaignCreateMaps`、`RlwCampaignList → RlwCamp` 并逐级退回，确认父子栈准确；
   - **加房与退房栈语义**：从 `MpwJoinRoomList` 加入房间进入 `RoomInfo`，按返回确认回到 `MpwMyRoomList`；在房间内主动退出/解散确认无残留已销毁房间；
   - **桌面 `Escape` 仲裁**：逐层关闭旧弹窗 → 关闭 `MapPreview` → 退回上级路由 → 回到 `Lobby` 静默无误退；进入战局确认 `Escape` 仍可取消 `ActionPlanner` / 地图编辑器回预览模式；
   - **移动端 `popstate` 模拟**：依次关闭 `CommonMapFilterPanel` / `ChatPanel` / `CommonConfirmPanel`；打开 `CommonBlockPanel` 确认阻断不穿透；退至 `Lobby` 根层首次弹 `A0194`、2s 超时重装哨兵、2s 内二次触发放行；
   - **APK 返回键钩子**：控制台调用 `window.TW_HANDLE_BACK_BUTTON()` 验证非根层返回 `true` 并退栈、根层返回 `false`；
   - **断线重连热刷新**：停留在 `Mrr/Mmr/AtrRoomInfo`、`MpwJoinRoomList`、`MpwMyRoomList`、`WatchWar` 时触发重连，验证自动拉取最新热数据；
   - **错误上报守卫**：在 `CLIENT_VERSION === "DEVELOP"` 下触发未捕获异常，确认弹出 `CommonErrorPanel` 且未向 Admin 发送私聊消息。

### Phase 4 验收结果记录（2026-12-28）
- **Phase 4 发现并修复的 2 项问题**：
  1. `src/gamePanels/Manager.ts` ESLint 清理：新增局部类型别名 `AnyPanelConfig` / `AnyUiPanel`（附单行 `eslint-disable-next-line @typescript-eslint/no-explicit-any` 理由说明，因 `PanelConfig<T>` / `IUiPanel<T>` 在 `OpenData` 上不可变），消除 11 条既有 `@typescript-eslint/no-explicit-any` 错误。
  2. 真机 E2E 捕获并修复 `UserLoginPanel` 误阻塞根层返回缺陷：`UserLoginPanel` 位于 `DisplayLayerId.Hud0`（无 Escape / 键盘监听），原未加入 `LEGACY_MODAL_EXEMPT_PANEL_IDS`，导致 `Login` 根层 `activeLegacyModalPanelIds` 为 `["UserLoginPanel"]`，使 `popstate` 与 `window.TW_HANDLE_BACK_BUTTON()` 永久返回 `"blocked"` 而无法触发 `A0194` 二次退出。已在 `src/uiBridges/LegacyUiShell.ts` 将 `"UserLoginPanel"` 加入 `LEGACY_MODAL_EXEMPT_PANEL_IDS`（15 → 16），并同步更新 `tests/app-core-bootstrap.test.mjs` 与 `tests/dom-host.test.mjs`（新增 `UserLoginPanel` 计入 `foregroundPanelIds` 但不计入 `modalPanelIds` 且 `triggerTopLegacyModalBack() === "none"` 断言）。
- **5 项全量校验结果（最终修复后全部通过，退出码均为 `0`）**：
  - `npm run check`（`tsc --noEmit`）：**0** 错误；
  - `npm test`（`node --experimental-vm-modules --test tests/*.test.mjs`）：**769 / 769** 通过（含 `panel-open-data-map`、`navigation-store`、`navigation-back-controller`、`navigation-overlay-coordinator`、`scene-navigation-boundary`、`dom-host`、`app-core-bootstrap`、`reconnect-sync`、`roguelike-m6-regression`、`compatibility`）；
  - `npm run testEgretCircleRef`：**7 / 7** 通过；
  - `npx eslint`（第 8 节指定的 10 个核心/桥接文件）：**0** 错误、**0** 警告；
  - `npm run build`（`tsc && vite build`）：**1.92s** 构建成功（`index` / `board` / `legacy` / `core` 分包正常）。
- **真机浏览器 E2E 验收结果（`chrome-devtools-local` MCP + 本地 `Twgs.MainServer` `ws://127.0.0.1:4000` + MySQL `3306` + Vite `5173`）**：
  1. **双壳零闪烁与完整栈链路**：`Lobby` ↔ 7 个非 `Ww` `LobbyMenu` 往返 + `replaceLobbyMenu` 互切全程 `LobbyTopPanel`/`LobbyBottomPanel` 关闭 `0` 次、重开 `0` 次、实例引用完全不变；`LobbyMenu{Ww}` 返回 `LobbyMenu{Mcr}` 再返回 `Lobby`；`McrCreateMapList → McrCreateSettings`（`mapId=1` 真实 `McrRoomCreator`）确认 `settingsPanelOpen: true`、`draftId` 打开期间存活、逐级退栈 3 次回 `Lobby` 且弹出后 `draft` 自动 GC；`CampaignCreateCampaigns → CampaignCreateMaps`（`campaignId=1`）逐级退栈 3 次回 `Lobby`；`RlwCampaignList` 正常打开（无进行中肉鸽存档时 `openRlwCamp()` 按业务守卫回到 `RlwCampaignList`）；全部 6 类 `RoomInfo`（`Mcr`/`Ccr`/`Mfr`/`Mmr`/`Mrr`/`Atr`）均正确打开对应 `*RoomInfoPanel`、关闭 `LobbyTopPanel`/`LobbyBottomPanel` 并维持 `[Lobby, LobbyMenu, MpwMyRoomList, RoomInfo]` 栈结构（`roomId=999999` 空响应探测时 `Ccr`/`Mfr` 触发既有 `_updateGroupButton` `Empty value` 异常，与导航无关）。
  2. **加房与退房/删房栈语义**：双隔离账号实测——User A（`1000017`）创建真实 MCR 房间 `roomId=6`，User B（`1000026`，独立隔离上下文）从 `MpwJoinRoomList` 调用 `reqMcrJoinRoom(6)` 进入 `RoomInfo{Mcr,6}`（规范栈 `[Lobby, LobbyMenu{Mcr}, MpwMyRoomList, RoomInfo{Mcr,6}]`），调用 `goBack()` 回到 `MpwMyRoomList`（而非 `MpwJoinRoomList`）；重进后 `reqMcrExitRoom(6)` 自退回 `MpwMyRoomList` 且无残留 `RoomInfo`；User A `reqMcrDeleteRoom(6)` 删除房间后回到 `MpwMyRoomList` 且 `McrRoomInfoPanel` 关闭。
  3. **桌面 `Escape` 仲裁与战局/编辑器放行**：在 `LobbyMenu{Mcr}` 依次打开 `MapPreview` + `ChatPanel`，真实 `Escape` 按键第 1 次关闭 `ChatPanel`（保留 `MapPreview`）、第 2 次关闭 `MapPreview`（保留 `LobbyMenu{Mcr}`）、第 3 次退回 `Lobby`、第 4 次在 `Lobby` 根层静默无操作（零 `FloatText`、`sentinelState: "armed"`）；在 `SinglePlayerWar`（`ActionPlanner` `stateId=13`）按 `Escape` 取消回 `Idle`（`0`）且未退出战局；在 `MapEditorWar`（`drawerMode=5` `DeleteUnit`）按 `Escape` 切回 `Preview`（`0`）且未退出编辑器。
  4. **移动端 `popstate` 仲裁、阻断防穿透与双根层 2s 二次退出**：`LobbyMenu{Mcr}` 叠加 `CommonMapFilterPanel`（`Hud0`）/ `ChatPanel`（`Hud0`，较新 `openSeq`）/ `CommonConfirmPanel`（`Notify0`），`activeLegacyModalPanelIds` 排除 `McrMainMenuPanel`；连续 3 次 `window.history.back()` 按 `CommonConfirmPanel → ChatPanel → CommonMapFilterPanel` 顺序关闭且哨兵保持 `"armed"`；打开 `CommonBlockPanel` 时 `history.back()` 完全阻断不穿透（路由仍为 `LobbyMenu{Mcr}`，哨兵立即重装 `"armed"`）；退出至 `Lobby` 根层首次 `history.back()` 弹 `A0194` Toast、进入 `"awaitingSecondExit"` 且停留当前页，等待 `2300ms` 后自动重装 `"armed"`，触发 `"awaitingSecondExit"` 后进入 `LobbyMenu{Mcr}` 亦立即重装 `"armed"`；在全新标签页（前置历史 `/favicon.ico`）分别于 **`Login` 根层**（修复 `UserLoginPanel` 后：`modalIds: []`、`TW_HANDLE_BACK_BUTTON() === false`）和 **`Lobby` 根层**执行 2s 内两次 `window.history.back()`，均真实退回 `/favicon.ico`。
  5. **Android APK 返回键钩子**：`LobbyMenu{Mcr}` 调用 `window.TW_HANDLE_BACK_BUTTON()` 返回 `true` 并退栈至 `Lobby`；`Lobby` 与 `Login` 根层调用均返回 `false`。
  6. **断线重连热刷新**：通过 `MessageContainer.decode` 观测 `WebSocket.prototype.send`，依次停留在 6 个目标路由并调用 `Networks_Manager.init()` 触发重连，全部 `missing: []`：`RoomInfo:Mrr`（`MsgMrrGetRoomPublicInfoArray`）、`RoomInfo:Mmr`（`MsgMmrGetRoomPublicInfoArray`）、`RoomInfo:Atr`（`MsgAtrGetRoomPublicInfoArray`）、`MpwJoinRoomList`（`MsgMcr/Ccr/MfrGetJoinableRoomIdArray`）、`MpwMyRoomList`（全部 6 类 `GetJoinedRoomIdArray`）、`WatchWar:Ongoing`（`MsgMpwWatchGetOngoingWarIdArray`）。
  7. **错误上报守卫**：在 `CLIENT_VERSION === "DEVELOP"`、已登录且 `connected` 状态下抛出合成未捕获错误 `phase0e1-e2e-dev-error-guard`，`CommonErrorPanel` 正常弹出且 `MsgChatAddMessage` 发送次数为 **`0`**。
- **控制台与清理确认**：业务控制台零非预期错误（仅含改写本地 `serverUrl` 前及 HMR 刷新后的远端 `wss://ws_legacy.tinywars.online/` 握手失败日志、场景 1 假 `roomId=999999` 探测触发的 2 条 `Empty value` 及场景 7 合成报错）。已关闭全部新建测试标签页（保留原始标签页 `4`），停止本次启动的 `Twgs.MainServer` 守护进程并确认端口 `4000` 已释放（保留预存 MySQL `6756`、Vite `34116` 与调试 Chrome `35712`）；测试房间 `roomId=6` 已通过 `reqMcrDeleteRoom` 删除（双账号加房测试期间本地开发库新增访客账号 `1000026`）。未在仓库或文档写入任何密码或 Token；未改动根 `README.md`；未执行 `git stage` / `git commit`。
